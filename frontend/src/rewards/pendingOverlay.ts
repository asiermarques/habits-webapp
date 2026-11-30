import type { ActiveReward, TransferPromptStatus } from '@habitsapp/shared';
import { routineCompleteEntries } from '@habitsapp/shared/routine';
import {
  computePot,
  flooredPot,
  isInAccrualWindow,
  lastWeekEarned,
  transferPrompts,
  withTransfers,
} from '@habitsapp/shared/pot';
import type { PendingEntryOp, PendingEntryRecord } from '@/entries/offlineStore';

export type OverlaidPot = {
  pot: number;
  // True while changes queued on this device may not be reflected on the server
  // yet: the figure is optimistic and must not be presented as confirmed.
  pending: boolean;
  // The weekly transfer prompts, recomputed with the queued changes applied.
  prompts: TransferPromptStatus[];
  // What the last settled Earning Week earned, recomputed with the queued
  // changes applied. Only a Continuous Reward shows it.
  lastWeekEarned?: number;
  // The dates of the Entries that earn, with the queued changes applied: what
  // the Home week track reads to show the week that has not settled yet.
  earningDates: string[];
  // A Routine Reward only: per member habit, the dates of its Entries with the
  // queued changes applied, so the card can tell which habits are missing today.
  habitEarningDates?: Record<number, string[]>;
};

// What the User still has to move: the sum of the prompts not yet marked.
export function totalToMove(prompts: readonly TransferPromptStatus[]): number {
  return prompts.filter((p) => !p.transferred).reduce((sum, p) => sum + p.amount, 0);
}

// What the User has already moved: the sum of the prompts marked as transferred.
export function totalTransferred(prompts: readonly TransferPromptStatus[]): number {
  return prompts.filter((p) => p.transferred).reduce((sum, p) => sum + p.amount, 0);
}

// Overlays pending offline Entry changes onto a Reward's server-derived Pot
// (BR-007), following `metrics/pendingOverlay.ts`. It re-runs the very same
// settlement the server does (`@habitsapp/shared/pot`) over the server's earning
// dates plus the queued creates, minus the queued deletions — so the rules
// (minimum, partial first week, Paused Days, Accrual Window, Tariff per week)
// live in one place.
//
// Queued edits of an Entry that already synced are flagged as pending but not
// applied: the queue holds the new date, not the one it replaces, so their
// effect on the Pot cannot be known here (the weekly chart overlay has the same
// limit). Edits of a still-unsynced create are applied, as they amend the create.
export function overlayPendingPot(
  reward: ActiveReward,
  pendingCreates: readonly PendingEntryRecord[],
  pendingOps: readonly PendingEntryOp[],
  today: string,
): OverlaidPot {
  const { routine } = reward;
  // A Routine Reward answers to every habit that is, or was, a member; a habit
  // Reward only to its own habit.
  const relevant = new Set<number>(
    routine
      ? [...routine.habitDefinitionIds, ...routine.previousMembers.flatMap((p) => p.habitIds)]
      : reward.habitDefinitionId === null
        ? []
        : [reward.habitDefinitionId],
  );
  const creates = pendingCreates.filter((p) => relevant.has(p.habitDefinitionId));
  const ops = pendingOps.filter(
    (op) => op.habitDefinitionId !== undefined && relevant.has(op.habitDefinitionId),
  );
  const serverLastWeek = reward.kind === 'continuous' ? { lastWeekEarned: reward.lastWeekEarned } : {};
  if (creates.length === 0 && ops.length === 0) {
    return {
      pot: reward.pot,
      pending: false,
      prompts: reward.prompts,
      earningDates: reward.earningDates,
      ...(reward.habitEarningDates && { habitEarningDates: reward.habitEarningDates }),
      ...serverLastWeek,
    };
  }

  // Queued creates add (in-window ones only, judged by the `recordedOn` stamped
  // when queued; a pre-upgrade record has none and counts) and queued deletions
  // remove, per habit.
  const applyQueued = (habitId: number | null, serverDates: readonly string[]): string[] => {
    const dates = [...serverDates];
    for (const create of creates) {
      if (create.habitDefinitionId !== habitId) continue;
      const recordedOn = create.recordedOn ?? create.date;
      if (isInAccrualWindow({ date: create.date, recordedOn })) dates.push(create.date);
    }
    for (const op of ops) {
      if (op.kind !== 'delete' || op.habitDefinitionId !== habitId) continue;
      const index = dates.indexOf(op.date);
      if (index >= 0) dates.splice(index, 1);
    }
    return dates;
  };

  let dates: string[];
  let habitEarningDates: Record<number, string[]> | undefined;
  if (routine) {
    // Apply the queue per habit first, then derive the Routine Complete Days with
    // the very same rule the server uses (`shared/src/routine.ts`).
    habitEarningDates = Object.fromEntries(
      [...relevant].map((id) => [id, applyQueued(id, reward.habitEarningDates?.[id] ?? [])]),
    );
    dates = routineCompleteEntries({
      members: routine.habitDefinitionIds,
      previous: routine.previousMembers,
      startDate: reward.startDate,
      entriesByHabit: new Map(
        Object.entries(habitEarningDates).map(([id, ds]) => [
          Number(id),
          ds.map((date) => ({ date, recordedOn: date })),
        ]),
      ),
    }).map((e) => e.date);
  } else {
    dates = applyQueued(reward.habitDefinitionId, reward.earningDates);
  }

  const config = {
    startDate: reward.startDate,
    tariff: reward.tariff,
    previousTariffs: reward.previousTariffs,
    // The habit's pause history (requirement 006): Paused Days never earn and
    // shrink their week's minimum, exactly as on the server.
    pauses: reward.pauses,
  };
  const potEntries = dates.map((date) => ({ date, recordedOn: date }));
  // A Continuous Reward has no price: nothing is capped.
  const price = reward.kind === 'priced' ? reward.price : null;
  // Marked weeks keep the amount recorded on the server; only the unmarked
  // ones are recomputed from the queued changes, and the marks consume the
  // price first (ADR 0006).
  const marked = reward.prompts.filter((p) => p.transferred);
  return {
    pot: flooredPot(computePot(config, potEntries, today), totalTransferred(reward.prompts), price),
    pending: true,
    prompts: withTransfers(transferPrompts({ ...config, price }, potEntries, today, marked), marked),
    earningDates: dates,
    ...(habitEarningDates && { habitEarningDates }),
    ...(reward.kind === 'continuous' && { lastWeekEarned: lastWeekEarned(config, potEntries, today) }),
  };
}
