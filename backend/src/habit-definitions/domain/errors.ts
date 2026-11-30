import { NotFoundError, ConflictError, ForbiddenError } from '../../shared/domain/errors/DomainError.js';
export { UserNotFoundError } from '../../users/domain/errors.js';

export class HabitDefinitionNotFoundError extends NotFoundError {
  constructor(id: number) {
    super(`habit definition ${id} not found`);
  }
}

export class TypeLockedError extends ConflictError {
  constructor() {
    super('type cannot change once entries exist');
  }
}

export class ArchivedHabitError extends ConflictError {
  constructor() {
    super('an archived habit cannot be changed');
  }
}

export class NothingToArchiveError extends ConflictError {
  constructor() {
    super('only a habit with entries can be archived');
  }
}

export class AlreadyArchivedError extends ConflictError {
  constructor() {
    super('habit is already archived');
  }
}

export class HabitDefinitionForbiddenError extends ForbiddenError {
  constructor() {
    super('habit definition belongs to another user');
  }
}

export class AlreadyPausedError extends ConflictError {
  constructor() {
    super('habit is already paused');
  }
}

export class NotPausedError extends ConflictError {
  constructor() {
    super('habit is not paused');
  }
}
