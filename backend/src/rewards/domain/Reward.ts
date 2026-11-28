import type { Reward, RewardStatus } from '@habitsapp/shared';
import {
  ActiveRewardExistsError,
  NoTransferDueError,
  TransferAlreadyMarkedError,
  NegativeHabitRewardError,
  RewardForbiddenError,
  RewardNotActiveError,
} from './errors.js';

export type { Reward, RewardStatus };

// The slice of a Habit Definition the Reward invariants need. Received through
// the HabitLookup port so this slice never imports `habit-definitions/`.
export type RewardHabit = { id: number; userId: number; positive: boolean };

// Invariants for attaching a new Reward to a habit (ADR 0005): only positive
// habits can carry one, and at most one Reward per habit may be active.
export function assertCanAttachReward(habit: RewardHabit, activeRewardsOnHabit: number): void {
  if (!habit.positive) throw new NegativeHabitRewardError();
  if (activeRewardsOnHabit > 0) throw new ActiveRewardExistsError();
}

// The Pot never exceeds the price (ADR 0005): the settlement that reaches the
// price is capped there, and that same settlement achieves the Reward.
export function cappedPot(derivedPot: number, price: number): number {
  return Math.min(price, derivedPot);
}

export function hasReachedPrice(derivedPot: number, price: number): boolean {
  return derivedPot >= price;
}

// Only an active Reward can be edited or abandoned, and only by its owner.
export function assertCanChange(reward: { userId: number; status: RewardStatus }, userId: number): void {
  if (reward.userId !== userId) throw new RewardForbiddenError();
  if (reward.status !== 'active') throw new RewardNotActiveError();
}

export type RewardPatch = { name?: string; price?: number; tariff?: number };

export type RewardEditPlan = {
  name: string;
  price: number;
  tariff: number;
  tariffChanged: boolean;
  // Set when the new price is at or below the Pot: the Reward is achieved
  // immediately, with the Pot capped at the new price.
  achieved: boolean;
};

export function planRewardEdit(
  reward: { name: string; price: number; tariff: number },
  patch: RewardPatch,
  derivedPot: number,
): RewardEditPlan {
  const price = patch.price ?? reward.price;
  const tariff = patch.tariff ?? reward.tariff;
  return {
    name: patch.name ?? reward.name,
    price,
    tariff,
    tariffChanged: tariff !== reward.tariff,
    achieved: hasReachedPrice(derivedPot, price),
  };
}

// Only the owner may mark a transfer, and a Reward of any status can have them:
// what is still to be moved survives the Reward being achieved or abandoned.
export function assertOwner(reward: { userId: number }, userId: number): void {
  if (reward.userId !== userId) throw new RewardForbiddenError();
}

// The week to mark must still have an unmarked prompt. A week already marked is
// a conflict; a week with no prompt (below the minimum, not settled yet, or
// after the Reward closed) is invalid. The amount is always the prompt's own:
// only a full transfer can be recorded.
export function pickPromptToMark(
  prompts: readonly { weekStart: string; amount: number; transferred: boolean }[],
  weekStart: string,
): { weekStart: string; amount: number } {
  const prompt = prompts.find((p) => p.weekStart === weekStart);
  if (!prompt) throw new NoTransferDueError();
  if (prompt.transferred) throw new TransferAlreadyMarkedError();
  return { weekStart: prompt.weekStart, amount: prompt.amount };
}
