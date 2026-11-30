import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../shared/domain/errors/DomainError.js';

export class RoutineNotFoundError extends NotFoundError {
  constructor(id: number) {
    super(`routine ${id} not found`);
  }
}

export class RoutineForbiddenError extends ForbiddenError {
  constructor() {
    super('routine belongs to another user');
  }
}

export class RoutineHabitNotFoundError extends NotFoundError {
  constructor(id: number) {
    super(`habit definition ${id} not found`);
  }
}

export class RoutineHabitForbiddenError extends ForbiddenError {
  constructor() {
    super('habit definition belongs to another user');
  }
}

export class NegativeHabitRoutineError extends ValidationError {
  constructor() {
    super('only positive habits can be part of a routine');
  }
}

export class ArchivedHabitRoutineError extends ConflictError {
  constructor() {
    super('an archived habit cannot be part of a routine');
  }
}

export class PausedHabitRoutineError extends ConflictError {
  constructor() {
    super('a paused habit cannot be added to a routine');
  }
}

export class TooFewRoutineHabitsError extends ValidationError {
  constructor(minimum: number) {
    super(`a routine needs at least ${minimum} different habits`);
  }
}
