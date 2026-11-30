import type { HabitDefinition } from '@habitsapp/shared';
export type { HabitDefinition };

import type { HabitType } from './HabitType.js';
import {
  AlreadyArchivedError,
  AlreadyPausedError,
  ArchivedHabitError,
  NothingToArchiveError,
  NotPausedError,
  TypeLockedError,
} from './errors.js';

export function resolvePositive(type: HabitType, positive?: boolean): boolean {
  if (type === 'workout' || type === 'writing') return true;
  return positive ?? true;
}

export type HabitPatch = {
  name?: string;
  type?: HabitType;
  positive?: boolean;
  color?: string;
};

// Returns the computed field updates to persist. An empty object means no change.
// Throws TypeLockedError when the type would change on a definition that has entries.
export function applyPatch(
  existing: HabitDefinition,
  patch: HabitPatch,
  hasEntries: boolean,
): HabitPatch {
  if (existing.archived) throw new ArchivedHabitError();
  const typeChanging = patch.type !== undefined && patch.type !== existing.type;
  if (typeChanging && hasEntries) throw new TypeLockedError();

  const newType = patch.type ?? existing.type;
  const newPositive = resolvePositive(newType, patch.positive ?? existing.positive);

  const updates: HabitPatch = {};
  if (patch.name !== undefined) updates.name = patch.name;
  if (patch.type !== undefined) updates.type = patch.type;
  if (newPositive !== existing.positive) updates.positive = newPositive;
  if (patch.color !== undefined && patch.color !== existing.color) updates.color = patch.color;

  return updates;
}

// Archiving is one-way and only makes sense for a habit that has Entries to keep;
// without Entries the plain delete already loses nothing.
export function assertArchivable(existing: HabitDefinition): void {
  if (existing.archived) throw new AlreadyArchivedError();
  if (!existing.hasEntries) throw new NothingToArchiveError();
}

// Pausing is a reversible break: any habit that is not archived can be paused
// (archiving is one-way and allows no change), but not twice in a row.
export function assertPausable(existing: HabitDefinition): void {
  if (existing.archived) throw new ArchivedHabitError();
  if (existing.paused) throw new AlreadyPausedError();
}

export function assertResumable(existing: HabitDefinition): void {
  if (!existing.paused) throw new NotPausedError();
}
