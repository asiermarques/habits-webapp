import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { db } from '../../shared/db/index.js';
import { entries, habitDefinitions, habitPauses, users, type DbHabitDefinition } from '../../shared/db/schema.js';
import type { HabitDefinition } from '../domain/HabitDefinition.js';
import {
  resolvePositive,
  applyPatch,
  assertArchivable,
  assertPausable,
  assertResumable,
  type HabitPatch,
} from '../domain/HabitDefinition.js';
import { pickColor, validateColor } from '../domain/Color.js';
import {
  HabitDefinitionForbiddenError,
  HabitDefinitionNotFoundError,
  UserNotFoundError,
} from '../domain/errors.js';
import type { HabitDefinitionRepository, InsertInput } from '../domain/HabitDefinitionRepository.js';
import type { EntryRepository } from '../../entries/domain/EntryRepository.js';
import { bumpDataVersion, userScope } from '../../shared/db/dataVersion.js';
import type { HabitRewardsPort } from './RewardsPort.js';
import type { HabitRoutinesPort } from './RoutinesPort.js';
import type { HabitEntriesPort } from './EntriesPort.js';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const SEED_DEFINITIONS: InsertInput[] = [
  { userId: 0, name: 'Running', type: 'workout' },
  { userId: 0, name: 'Rowing', type: 'workout' },
  { userId: 0, name: 'Writing', type: 'writing' },
  { userId: 0, name: 'Reading', type: 'custom', positive: true },
  { userId: 0, name: 'Meat consuming', type: 'custom', positive: false },
  { userId: 0, name: 'Fast food consuming', type: 'custom', positive: false },
  { userId: 0, name: 'Cooking', type: 'custom', positive: true },
  { userId: 0, name: 'Social interactions', type: 'custom', positive: true },
];

function toHabitDefinition(row: DbHabitDefinition, entryCount = 0, paused = false): HabitDefinition {
  return {
    id: row.id,
    userId: row.userId!,
    name: row.name,
    type: row.type,
    positive: row.positive,
    color: row.color,
    createdAt: row.createdAt,
    hasEntries: entryCount > 0,
    archived: row.archivedAt !== null,
    // Archiving is final: an Archived Habit is never reported as paused, even
    // when it was archived during a pause (the pause history is left as it was).
    paused: paused && row.archivedAt === null,
    entryCount,
  };
}

function entryCounts(): Map<number, number> {
  const rows = db
    .select({ id: entries.habitDefinitionId, count: sql<number>`count(*)` })
    .from(entries)
    .groupBy(entries.habitDefinitionId)
    .all();
  return new Map(rows.map((r) => [r.id, r.count]));
}

// Ids of the habits with an open pause (paused now).
function pausedIds(client: typeof db | Tx): Set<number> {
  const rows = client
    .select({ id: habitPauses.habitDefinitionId })
    .from(habitPauses)
    .where(isNull(habitPauses.resumedOn))
    .all();
  return new Set(rows.map((r) => r.id));
}

function isPaused(client: typeof db | Tx, id: number): boolean {
  return (
    client
      .select({ id: habitPauses.id })
      .from(habitPauses)
      .where(and(eq(habitPauses.habitDefinitionId, id), isNull(habitPauses.resumedOn)))
      .get() !== undefined
  );
}

export class DrizzleHabitDefinitionRepository implements HabitDefinitionRepository {
  constructor(
    private readonly entryRepo?: EntryRepository,
    private readonly rewards?: HabitRewardsPort,
    private readonly routines?: HabitRoutinesPort,
    private readonly entryPort?: HabitEntriesPort,
  ) {}

  listByUser(userId: number): HabitDefinition[] {
    const rows = db
      .select()
      .from(habitDefinitions)
      .where(eq(habitDefinitions.userId, userId))
      .orderBy(asc(habitDefinitions.id))
      .all();
    const counts = entryCounts();
    const paused = pausedIds(db);
    return rows.map((row) => toHabitDefinition(row, counts.get(row.id) ?? 0, paused.has(row.id)));
  }

  findById(id: number): HabitDefinition | undefined {
    const row = db.select().from(habitDefinitions).where(eq(habitDefinitions.id, id)).get();
    if (!row) return undefined;
    return toHabitDefinition(row, this.entryRepo?.countEntriesForDefinition(id) ?? 0, isPaused(db, id));
  }

  insert(input: InsertInput): HabitDefinition {
    return db.transaction((tx) => {
      const user = tx.select().from(users).where(eq(users.id, input.userId)).get();
      if (!user) throw new UserNotFoundError(input.userId);

      const positive = resolvePositive(input.type, input.positive);
      // Validate explicit color against the curated set; bypass for backup restore handled in backup slice.
      if (input.color !== undefined) validateColor(input.color, positive);
      // Honor an explicit color (backup restore / user selection); otherwise auto-assign from the palette.
      const color = input.color ?? pickColor(positive, this.countPositiveByUserInTx(input.userId, tx));

      const inserted = tx
        .insert(habitDefinitions)
        .values({ userId: input.userId, name: input.name, type: input.type, positive, color })
        .returning()
        .get();

      bumpDataVersion(tx, userScope(input.userId));

      return toHabitDefinition(inserted, 0);
    });
  }

  update(id: number, patch: HabitPatch): HabitDefinition {
    return db.transaction((tx) => {
      const row = tx.select().from(habitDefinitions).where(eq(habitDefinitions.id, id)).get();
      if (!row) throw new HabitDefinitionNotFoundError(id);

      const entryCount = this.entryRepo?.countEntriesForDefinition(id) ?? 0;
      const hasEntries = entryCount > 0;
      const existing = toHabitDefinition(row, entryCount, isPaused(tx, id));

      if (patch.color !== undefined) {
        const newType = patch.type ?? existing.type;
        const newPositive = resolvePositive(newType, patch.positive ?? existing.positive);
        validateColor(patch.color, newPositive);
      }

      const updates = applyPatch(existing, patch, hasEntries);

      // Nothing to write means nothing to announce — see the same guard in
      // DrizzleUserRepository.update.
      if (Object.keys(updates).length === 0) {
        return existing;
      }

      const updated = tx
        .update(habitDefinitions)
        .set(updates)
        .where(eq(habitDefinitions.id, id))
        .returning()
        .get();

      // A negative habit can never carry a Reward: abandon it in the same
      // transaction so the two cannot disagree.
      if (existing.positive && !updated.positive && updated.userId !== null) {
        this.rewards?.abandonActiveRewardOf(tx, {
          id,
          userId: updated.userId,
          name: updated.name,
        });
      }

      // A habit that turns negative leaves every Routine in the same transaction.
      if (existing.positive && !updated.positive && updated.userId !== null) {
        this.routines?.removeHabitFromRoutines(tx, { id, userId: updated.userId });
      }

      // userId is nullable in the schema; a definition with no owner belongs to
      // no per-user scope, so there is nothing for another device to converge on.
      if (updated.userId !== null) bumpDataVersion(tx, userScope(updated.userId));

      return toHabitDefinition(updated, entryCount, existing.paused);
    });
  }

  archive(id: number): HabitDefinition {
    return db.transaction((tx) => {
      const row = tx.select().from(habitDefinitions).where(eq(habitDefinitions.id, id)).get();
      if (!row) throw new HabitDefinitionNotFoundError(id);

      const entryCount = this.entryRepo?.countEntriesForDefinition(id) ?? 0;
      assertArchivable(toHabitDefinition(row, entryCount));

      // Same order as delete: the Reward is closed (keeping the habit's name and
      // the Pot derived from the Entries, which stay) and the habit leaves its
      // Routines before the habit is marked archived.
      if (row.userId !== null) {
        this.rewards?.abandonActiveRewardOf(
          tx,
          { id, userId: row.userId, name: row.name },
          { keepHabitName: true },
        );
        this.routines?.removeHabitFromRoutines(tx, { id, userId: row.userId });
      }

      const archived = tx
        .update(habitDefinitions)
        .set({ archivedAt: sql`CURRENT_TIMESTAMP` })
        .where(eq(habitDefinitions.id, id))
        .returning()
        .get();

      if (row.userId !== null) bumpDataVersion(tx, userScope(row.userId));

      return toHabitDefinition(archived, entryCount);
    });
  }

  pause(id: number, userId: number, today: string): HabitDefinition {
    return db.transaction((tx) => {
      const existing = this.findOwnedInTx(tx, id, userId);
      assertPausable(existing);

      // Same order as archive(): the habit leaves its Routines (a Routine left
      // with fewer than two habits is deleted and its Reward abandoned) before
      // the pause is recorded, all in this one transaction (BR-005). The habit's
      // own Reward stays active: Paused Days are skipped by the settlement.
      this.routines?.removeHabitFromRoutines(tx, { id, userId });

      tx.insert(habitPauses).values({ habitDefinitionId: id, pausedOn: today }).run();
      bumpDataVersion(tx, userScope(userId));

      return { ...existing, paused: true };
    });
  }

  resume(id: number, userId: number, today: string): HabitDefinition {
    return db.transaction((tx) => {
      const existing = this.findOwnedInTx(tx, id, userId);
      assertResumable(existing);

      const open = tx
        .select()
        .from(habitPauses)
        .where(and(eq(habitPauses.habitDefinitionId, id), isNull(habitPauses.resumedOn)))
        .get()!;
      // A resume dated before its pause (a clock behind) leaves no Paused Day
      // rather than an inverted range.
      const resumedOn = today < open.pausedOn ? open.pausedOn : today;
      tx.update(habitPauses).set({ resumedOn }).where(eq(habitPauses.id, open.id)).run();
      bumpDataVersion(tx, userScope(userId));

      return { ...existing, paused: false };
    });
  }

  delete(id: number): void {
    db.transaction((tx) => {
      const row = tx.select().from(habitDefinitions).where(eq(habitDefinitions.id, id)).get();
      if (!row) throw new HabitDefinitionNotFoundError(id);

      // The Reward outlives its habit (FK is SET NULL) and stays in the history,
      // so it is abandoned first, keeping the habit's name. Its final Pot is
      // derived from the Entries, which therefore must still exist here.
      if (row.userId !== null) {
        this.rewards?.abandonActiveRewardOf(
          tx,
          { id, userId: row.userId, name: row.name },
          { keepHabitName: true },
        );
      }

      if (row.userId !== null) {
        this.routines?.removeHabitFromRoutines(tx, { id, userId: row.userId });
      }

      // Delete completely: the Entries go with the habit, in the same transaction.
      this.entryPort?.deleteEntriesOf(tx, id);

      tx.delete(habitDefinitions).where(eq(habitDefinitions.id, id)).run();

      if (row.userId !== null) bumpDataVersion(tx, userScope(row.userId));
    });
  }

  countPositiveByUser(userId: number): number {
    return db
      .select()
      .from(habitDefinitions)
      .where(and(eq(habitDefinitions.userId, userId), eq(habitDefinitions.positive, true)))
      .all().length;
  }

  seedFor(userId: number): void {
    for (const def of SEED_DEFINITIONS) {
      this.insert({ ...def, userId });
    }
  }

  private findOwnedInTx(tx: Tx, id: number, userId: number): HabitDefinition {
    const row = tx.select().from(habitDefinitions).where(eq(habitDefinitions.id, id)).get();
    if (!row) throw new HabitDefinitionNotFoundError(id);
    if (row.userId !== userId) throw new HabitDefinitionForbiddenError();
    const entryCount = this.entryRepo?.countEntriesForDefinition(id) ?? 0;
    return toHabitDefinition(row, entryCount, isPaused(tx, id));
  }

  private countPositiveByUserInTx(userId: number, tx: Tx): number {
    return tx
      .select()
      .from(habitDefinitions)
      .where(and(eq(habitDefinitions.userId, userId), eq(habitDefinitions.positive, true)))
      .all().length;
  }
}
