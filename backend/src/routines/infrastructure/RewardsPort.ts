import type { Tx } from '../../shared/db/dataVersion.js';

// What the routines adapter needs from the Reward slice, injected from app.ts so
// this slice never imports `rewards/`. Both calls take the open transaction so
// the Reward changes atomically with the Routine change that caused it. Lives in
// `infrastructure/` because it carries a Drizzle transaction handle.
export interface RoutineRewardsPort {
  // Throws a ConflictError when the Routine has an active Reward and one of the
  // added habits is already covered by another active Reward (BR-004).
  assertCanAddHabits(tx: Tx, routine: { id: number }, addedHabitIds: readonly number[]): void;
  // Abandons the Routine's active Reward, if any, and keeps the Routine's name
  // and members on its Rewards for the history (BR-007). Call before deleting
  // the Routine.
  abandonActiveRewardOfRoutine(
    tx: Tx,
    routine: { id: number; userId: number; name: string },
    today?: string,
  ): void;
}
