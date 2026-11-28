import type { Routine, RoutineHabit } from './Routine.js';

// Port onto Habit Definitions, injected from app.ts. Structurally satisfied by
// the habit-definitions repository.
export interface HabitLookup {
  findById(id: number): RoutineHabit | undefined;
}

export interface RoutineRepository {
  listByUser(userId: number): Routine[];
  insert(input: { userId: number; name: string; habitDefinitionIds: number[] }): Routine;
  update(
    id: number,
    userId: number,
    // `today` is the User's local day: a membership change reaches only the
    // weeks that have not settled by then.
    patch: { name?: string; habitDefinitionIds?: number[]; today?: string },
  ): Routine;
  delete(id: number, userId: number): void;
}
