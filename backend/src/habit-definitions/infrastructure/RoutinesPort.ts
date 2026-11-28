import type { Tx } from '../../shared/db/dataVersion.js';

// What the habit-definitions adapter needs from the Routine slice, injected from
// app.ts so this slice never imports `routines/`. It takes the open transaction
// so the membership change commits or rolls back with the habit change (BR-006).
// Lives in `infrastructure/` because it carries a Drizzle transaction handle.
export interface HabitRoutinesPort {
  // Removes the habit from every Routine of its User. A Routine left with fewer
  // than the minimum number of habits is deleted (OQ-001).
  removeHabitFromRoutines(tx: Tx, habit: { id: number; userId: number }): void;
}
