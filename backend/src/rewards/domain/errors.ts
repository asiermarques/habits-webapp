import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../shared/domain/errors/DomainError.js';

export class RewardHabitNotFoundError extends NotFoundError {
  constructor(id: number) {
    super(`habit definition ${id} not found`);
  }
}

export class RewardHabitForbiddenError extends ForbiddenError {
  constructor() {
    super('habit definition belongs to another user');
  }
}

export class NegativeHabitRewardError extends ValidationError {
  constructor() {
    super('only positive habits can carry a reward');
  }
}

export class ActiveRewardExistsError extends ConflictError {
  constructor() {
    super('this habit already has an active reward');
  }
}

export class RewardNotFoundError extends NotFoundError {
  constructor(id: number) {
    super(`reward ${id} not found`);
  }
}

export class RewardForbiddenError extends ForbiddenError {
  constructor() {
    super('reward belongs to another user');
  }
}

export class RewardNotActiveError extends ConflictError {
  constructor() {
    super('only an active reward can be changed');
  }
}

export class TransferAlreadyMarkedError extends ConflictError {
  constructor() {
    super('that week has already been marked as transferred');
  }
}

export class NoTransferDueError extends ValidationError {
  constructor() {
    super('no transfer is due for that week');
  }
}
