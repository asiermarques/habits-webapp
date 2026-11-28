import type { Tx } from '../../shared/db/dataVersion.js';

// What the habit-definitions adapter needs from the Reward slice, injected from
// app.ts so this slice never imports `rewards/`. It takes the open transaction
// so the Reward is abandoned atomically with the habit change that caused it.
// Lives in `infrastructure/` rather than `domain/` because it carries a Drizzle
// transaction handle, which the pure domain layer must not know about.
export interface HabitRewardsPort {
  // Abandons the habit's active Reward, if any. `keepHabitName` snapshots the
  // habit's name onto the Reward when the habit is about to be deleted.
  abandonActiveRewardOf(
    tx: Tx,
    habit: { id: number; userId: number; name: string },
    options?: { keepHabitName?: boolean },
  ): void;
}
