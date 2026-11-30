import type { Routine } from '@habitsapp/shared';
import {
  NegativeHabitRoutineError,
  ArchivedHabitRoutineError,
  PausedHabitRoutineError,
  RoutineForbiddenError,
  RoutineHabitForbiddenError,
  RoutineHabitNotFoundError,
  TooFewRoutineHabitsError,
} from './errors.js';

export type { Routine };

// OQ-001: a Routine groups habits, so it needs at least two of them.
export const MIN_ROUTINE_HABITS = 2;

// The slice of a Habit Definition the Routine invariants need, received through
// the HabitLookup port so this slice never imports `habit-definitions/`.
export type RoutineHabit = {
  id: number;
  userId: number;
  positive: boolean;
  archived?: boolean;
  paused?: boolean;
};

// Members of a Routine (BR-001): at least two different habits, each existing,
// owned by the same User (403 otherwise) and positive (400 otherwise).
// Returns the de-duplicated ids in the order given.
export function assertValidMembers(
  userId: number,
  ids: readonly number[],
  find: (id: number) => RoutineHabit | undefined,
): number[] {
  const distinct = [...new Set(ids)];
  if (distinct.length < MIN_ROUTINE_HABITS) throw new TooFewRoutineHabitsError(MIN_ROUTINE_HABITS);
  for (const id of distinct) {
    const habit = find(id);
    if (!habit) throw new RoutineHabitNotFoundError(id);
    if (habit.userId !== userId) throw new RoutineHabitForbiddenError();
    if (!habit.positive) throw new NegativeHabitRoutineError();
    if (habit.archived) throw new ArchivedHabitRoutineError();
    if (habit.paused) throw new PausedHabitRoutineError();
  }
  return distinct;
}

export function assertOwner(routine: { userId: number }, userId: number): void {
  if (routine.userId !== userId) throw new RoutineForbiddenError();
}
