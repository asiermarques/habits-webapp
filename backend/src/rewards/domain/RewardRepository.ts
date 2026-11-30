import type { TransferPrompt } from '@habitsapp/shared';
import type { Reward, RewardPatch } from './Reward.js';

// Exactly one of `habitDefinitionId` and `routineId` is set; the HTTP schema
// enforces it and the adapter rejects anything else.
type RewardTarget = { habitDefinitionId?: number; routineId?: number };

export type InsertRewardInput = RewardTarget &
  (
    | {
        kind: 'priced';
        userId: number;
        name: string;
        price: number;
        tariff: number;
        startDate: string;
      }
    | {
        kind: 'continuous';
        userId: number;
        tariff: number;
        startDate: string;
      }
  );

// Port onto Habit Definitions, injected from app.ts. Structurally satisfied by
// the habit-definitions repository; declared here so this slice never imports
// another slice's domain or infrastructure.
export interface HabitLookup {
  findById(
    id: number,
  ): { id: number; userId: number; positive: boolean; archived?: boolean; paused?: boolean } | undefined;
}

// Port onto Routines, injected from app.ts like HabitLookup. Structurally
// satisfied by the routines repository.
export interface RoutineLookup {
  findById(id: number): { id: number; userId: number; name: string; habitDefinitionIds: number[] } | undefined;
  // Ids of the Routines that include at least one of the given habits.
  routineIdsContainingAny(habitIds: readonly number[]): number[];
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
