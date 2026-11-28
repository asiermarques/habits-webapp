import type { ActiveReward, TransferPromptStatus } from '@habitsapp/shared';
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
// (minimum, partial first week, Accrual Window, Tariff per week) live in one
// place.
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
  const creates = pendingCreates.filter((p) => p.habitDefinitionId === reward.habitDefinitionId);
  const ops = pendingOps.filter((op) => op.habitDefinitionId === reward.habitDefinitionId);
  const serverLastWeek = reward.kind === 'continuous' ? { lastWeekEarned: reward.lastWeekEarned } : {};
  if (creates.length === 0 && ops.length === 0) {
    return {
      pot: reward.pot,
      pending: false,
      prompts: reward.prompts,
      earningDates: reward.earningDates,
      ...serverLastWeek,
    };
  }

  const dates = [...reward.earningDates];
  for (const create of creates) {
    // Stamped when it was queued; a pre-upgrade record has none and counts.
    const recordedOn = create.recordedOn ?? create.date;
    if (isInAccrualWindow({ date: create.date, recordedOn })) dates.push(create.date);
  }
  for (const op of ops) {
    if (op.kind !== 'delete') continue;
    const index = dates.indexOf(op.date);
    if (index >= 0) dates.splice(index, 1);
  }

  const config = {
    startDate: reward.startDate,
    tariff: reward.tariff,
    previousTariffs: reward.previousTariffs,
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
    ...(reward.kind === 'continuous' && { lastWeekEarned: lastWeekEarned(config, potEntries, today) }),
  };
}
