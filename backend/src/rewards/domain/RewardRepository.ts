import type { TransferPrompt } from '@habitsapp/shared';
import type { Reward, RewardPatch } from './Reward.js';

export type InsertRewardInput =
  | {
      kind: 'priced';
      userId: number;
      habitDefinitionId: number;
      name: string;
      price: number;
      tariff: number;
      startDate: string;
    }
  | {
      kind: 'continuous';
      userId: number;
      habitDefinitionId: number;
      tariff: number;
      startDate: string;
    };

// Port onto Habit Definitions, injected from app.ts. Structurally satisfied by
// the habit-definitions repository; declared here so this slice never imports
// another slice's domain or infrastructure.
export interface HabitLookup {
  findById(id: number): { id: number; userId: number; positive: boolean } | undefined;
}

export interface RewardRepository {
  insert(input: InsertRewardInput): Reward;
  // Edits an active Reward owned by `userId`. A Tariff change reaches only the
  // weeks that have not settled by `today`; a price at or below the Pot achieves
  // the Reward immediately.
  update(id: number, userId: number, patch: RewardPatch, today: string): Reward;
  // Moves an active Reward to abandoned, keeping the Pot it had reached.
  abandon(id: number, userId: number, today: string): Reward;
  // Closes an active Priced Reward (abandoned, or achieved if it had already
  // reached its price) and starts a Continuous Reward on the same habit from
  // `today`, in one transaction. Returns the new Continuous Reward.
  switchToContinuous(id: number, userId: number, tariff: number, today: string): Reward;
  // Records that the User moved the money for one weekly prompt, for its full
  // amount. Works on a Reward of any status; never touches the Pot.
  markTransferred(id: number, userId: number, weekStart: string, today: string): TransferPrompt;
  // Records the active -> achieved transition for every Reward of the User
  // whose settled weeks have reached the price; returns the ids it moved.
  // Idempotent: a Reward is moved at most once.
  settleAchieved(userId: number, today: string): number[];
}
