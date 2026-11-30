// Import orchestration. Spans two slices, so it composes their injected
// repository ports rather than touching tables directly (per the cross-slice
// rule). Merge-skip semantics: existing definitions (by name and archived state) and existing
// entries (by habit + date) are left untouched, making re-import idempotent.
//
// The caller must validate the bundle first (see http/schemas.ts) — by the time
// we get here, entry data is well-formed and every habitName resolves.
import type { BackupEntry, BackupHabitDefinition, EntryData, ImportResult } from '@habitsapp/shared';
import type { HabitDefinitionRepository } from '../habit-definitions/domain/HabitDefinitionRepository.js';
import { resolveDefinitionIndex } from './resolveDefinition.js';
import type { EntryRepository } from '../entries/domain/EntryRepository.js';

type Importable = {
  habitDefinitions: BackupHabitDefinition[];
  entries: BackupEntry[];
};

export function importBackup(
  userId: number,
  bundle: Importable,
  habitRepo: HabitDefinitionRepository,
  entryRepo: EntryRepository,
  today: string,
): ImportResult {
  // Definitions match by name AND archived state, never across states: an
  // Archived "Running" and an active one are two different habits.
  const stateKey = (name: string, archived: boolean) => `${archived ? 'a' : 'p'}:${name}`;
  const existing = new Map(
    habitRepo.listByUser(userId).map((d) => [stateKey(d.name, d.archived), d.id]),
  );

  let habitsCreated = 0;
  let habitsSkipped = 0;
  // Per bundle definition: the id it maps to, and whether it already existed
  // archived (its Entries are frozen, so the bundle's are skipped).
  const idByIndex: number[] = [];
  const frozen = new Set<number>();
  const toArchive: number[] = [];
  const toPause: number[] = [];
  bundle.habitDefinitions.forEach((def, i) => {
    const archived = def.archived === true;
    const found = existing.get(stateKey(def.name, archived));
    if (found !== undefined) {
      habitsSkipped++;
      idByIndex[i] = found;
      if (archived) frozen.add(i);
      return;
    }
    const created = habitRepo.insert({
      userId,
      name: def.name,
      type: def.type,
      positive: def.positive,
      color: def.color,
    });
    existing.set(stateKey(def.name, archived), created.id);
    idByIndex[i] = created.id;
    habitsCreated++;
    // Archived only after its Entries are in: an Archived Habit takes no new ones.
    if (archived) toArchive.push(created.id);
    // Paused the same way, after its Entries: a Paused Habit takes no new ones.
    // The paused state never splits a match, so an existing habit is left as it is.
    else if (def.paused === true) toPause.push(created.id);
  });

  let entriesCreated = 0;
  let entriesSkipped = 0;
  for (const entry of bundle.entries) {
    const defIndex = resolveDefinitionIndex(bundle.habitDefinitions, entry); // guaranteed by up-front validation
    const habitId = idByIndex[defIndex];
    if (frozen.has(defIndex) || entryRepo.existsOnDate(habitId, entry.date)) {
      entriesSkipped++;
      continue;
    }
    entryRepo.insert({
      habitDefinitionId: habitId,
      userId,
      date: entry.date,
      data: entry.data as EntryData,
    });
    entriesCreated++;
  }

  // A freshly created habit has no Reward and no Routine, so archiving it only
  // marks it.
  for (const id of toArchive) habitRepo.archive(id);
  // The pause starts on the import day. A fresh habit is in no Routine.
  for (const id of toPause) habitRepo.pause(id, userId, today);

  return { habitsCreated, habitsSkipped, entriesCreated, entriesSkipped };
}
