import type { Tx } from '../../shared/db/dataVersion.js';

// What the habit-definitions adapter needs from the Entry slice to delete a
// habit completely, injected from app.ts so this slice never imports `entries/`.
// It takes the open transaction so the Entries go (or stay) with the habit.
// Lives in `infrastructure/` because it carries a Drizzle transaction handle.
export interface HabitEntriesPort {
  // Removes every Entry of the habit (their Entry Data rows cascade). Returns
  // how many were removed.
  deleteEntriesOf(tx: Tx, habitId: number): number;
}
