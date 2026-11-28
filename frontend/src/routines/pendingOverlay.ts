import type { RoutineToday } from '@habitsapp/shared';
import type { PendingEntryOp, PendingEntryRecord } from '@/entries/offlineStore';

export type OverlaidRoutineToday = RoutineToday & {
  // True while changes queued on this device may not be on the server yet: the
  // standing is optimistic and must not be presented as confirmed.
  pending: boolean;
};

// Overlays the Entries queued offline onto a Routine's server standing for
// today (BR-002), following `rewards/pendingOverlay.ts`: queued creates dated
// today add, queued deletions dated today remove. The server's per-habit count
// says whether another Entry remains after a deletion. Queued edits of a synced
// Entry are not applied (the queue holds only the new date), as in the other
// overlays.
export function overlayRoutineToday(
  routine: RoutineToday,
  pendingCreates: readonly PendingEntryRecord[],
  pendingOps: readonly PendingEntryOp[],
  today: string,
): OverlaidRoutineToday {
  const members = [...routine.done, ...routine.missing];
  const counts = new Map(members.map((id) => [id, routine.counts[id] ?? 0]));
  let pending = false;

  for (const c of pendingCreates) {
    if (c.date !== today || !counts.has(c.habitDefinitionId)) continue;
    counts.set(c.habitDefinitionId, counts.get(c.habitDefinitionId)! + 1);
    pending = true;
  }
  for (const op of pendingOps) {
    if (op.kind !== 'delete' || op.date !== today || !counts.has(op.habitDefinitionId)) continue;
    counts.set(op.habitDefinitionId, Math.max(0, counts.get(op.habitDefinitionId)! - 1));
    pending = true;
  }
  if (!pending) return { ...routine, pending: false };

  const doneIds = members.filter((id) => (counts.get(id) ?? 0) > 0);
  const missing = members.filter((id) => !doneIds.includes(id));
  // Habits that became missing again are listed after the ones that still were.
  const stillMissing = routine.missing.filter((id) => missing.includes(id));
  const reopened = missing.filter((id) => !stillMissing.includes(id));
  return {
    ...routine,
    done: doneIds,
    missing: [...stillMissing, ...reopened],
    complete: missing.length === 0,
    counts: Object.fromEntries(counts),
    pending: true,
  };
}
