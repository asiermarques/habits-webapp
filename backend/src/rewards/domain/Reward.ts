import type { Reward, RewardStatus } from '@habitsapp/shared';
import {
  ActiveRewardExistsError,
  NoTransferDueError,
  TransferAlreadyMarkedError,
  NegativeHabitRewardError,
  ArchivedHabitRewardError,
  PausedHabitRewardError,
  ContinuousPricingIncompleteError,
  NotAPricedRewardError,
  RewardForbiddenError,
  RewardNotActiveError,
} from './errors.js';

export type { Reward, RewardStatus };

// The slice of a Habit Definition the Reward invariants need. Received through
// the HabitLookup port so this slice never imports `habit-definitions/`.
export type RewardHabit = {
  id: number;
  userId: number;
  positive: boolean;
  archived?: boolean;
  paused?: boolean;
};

// Invariants for attaching a new Reward to a habit (ADR 0005): only positive
// habits can carry one, and at most one Reward per habit may be active. A
// Paused Habit keeps the Reward it has but gets no new one (006 OQ-001).
export function assertCanAttachReward(habit: RewardHabit, activeRewardsOnHabit: number): void {
  if (!habit.positive) throw new NegativeHabitRewardError();
  if (habit.archived) throw new ArchivedHabitRewardError();
  if (habit.paused) throw new PausedHabitRewardError();
  if (activeRewardsOnHabit > 0) throw new ActiveRewardExistsError();
}

// The Pot of a Priced Reward never exceeds its price (ADR 0005): the settlement
// that reaches the price is capped there, and that same settlement achieves the
// Reward. A Continuous Reward has no price (`null`) and is never capped.
export function cappedPot(derivedPot: number, price: number | null): number {
  return price === null ? derivedPot : Math.min(price, derivedPot);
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
  kind: 'priced' | 'continuous';
  name: string | null;
  price: number | null;
  tariff: number;
  tariffChanged: boolean;
  // Set when a price is given and the Pot is at or above it: the Reward is
  // achieved immediately, with the Pot capped at that price.
  achieved: boolean;
};

type EditableReward = {
  kind: 'priced' | 'continuous';
  name: string | null;
  price: number | null;
  tariff: number;
};

// What an edit does to a Reward (ADR 0006). A Priced Reward takes any of name,
// price and Tariff. A Continuous Reward takes a Tariff; giving it a name *and* a
// price turns the same Reward into a Priced one, and either alone is invalid.
export function planRewardEdit(
  reward: EditableReward,
  patch: RewardPatch,
  derivedPot: number,
): RewardEditPlan {
  const tariff = patch.tariff ?? reward.tariff;
  const tariffChanged = tariff !== reward.tariff;

  if (reward.kind === 'continuous') {
    if ((patch.name === undefined) !== (patch.price === undefined)) {
      throw new ContinuousPricingIncompleteError();
    }
    if (patch.name !== undefined && patch.price !== undefined) {
      return {
        kind: 'priced',
        name: patch.name,
        price: patch.price,
        tariff,
        tariffChanged,
        achieved: hasReachedPrice(derivedPot, patch.price),
      };
    }
    return { kind: 'continuous', name: null, price: null, tariff, tariffChanged, achieved: false };
  }

  const price = patch.price ?? reward.price!;
  return {
    kind: 'priced',
    name: patch.name ?? reward.name,
    price,
    tariff,
    tariffChanged,
    achieved: hasReachedPrice(derivedPot, price),
  };
}

// Switching a Priced Reward to a Continuous one only makes sense for a Priced
// Reward, and the new Reward needs a positive Tariff.
export function assertCanSwitchToContinuous(reward: { kind: 'priced' | 'continuous' }): void {
  if (reward.kind !== 'priced') throw new NotAPricedRewardError();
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
