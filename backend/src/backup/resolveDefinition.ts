// Which habit definition of a bundle an entry belongs to. Shared by the schema
// validation and the import so both agree. Names alone are ambiguous once an
// Archived and an active habit may share one, hence the bundle-local `key`.
import type { BackupEntry, BackupHabitDefinition } from '@habitsapp/shared';

export function resolveDefinitionIndex(
  defs: readonly BackupHabitDefinition[],
  entry: Pick<BackupEntry, 'habitName' | 'habitKey'>,
): number {
  if (entry.habitKey !== undefined) return defs.findIndex((d) => d.key === entry.habitKey);
  const active = defs.findIndex((d) => d.name === entry.habitName && !d.archived);
  return active !== -1 ? active : defs.findIndex((d) => d.name === entry.habitName);
}
