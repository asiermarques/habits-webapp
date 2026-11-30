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

export class PausedHabitRewardError extends ConflictError {
  constructor() {
    super('a paused habit cannot get a new reward: resume it first');
  }
}

export class ArchivedHabitRewardError extends ConflictError {
  constructor() {
    super('an archived habit cannot carry a reward');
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

export class ContinuousPricingIncompleteError extends ValidationError {
  constructor() {
    super('give a continuous reward both a name and a price, or neither');
  }
}

export class NotAPricedRewardError extends ValidationError {
  constructor() {
    super('only a reward with a price can be switched to a continuous reward');
  }
}

export class RewardRoutineNotFoundError extends NotFoundError {
  constructor(id: number) {
    super(`routine ${id} not found`);
  }
}

export class RewardRoutineForbiddenError extends ForbiddenError {
  constructor() {
    super('routine belongs to another user');
  }
}

// BR-004: a habit is covered by at most one active Reward. The message names the
// Reward that is in the way, so the User knows which one to abandon.
export class HabitAlreadyCoveredError extends ConflictError {
  constructor(label: string) {
    super(`a habit involved is already covered by the active reward "${label}"; abandon it first`);
  }
}

export class RewardTargetMissingError extends ValidationError {
  constructor() {
    super('a reward needs a habit or a routine');
  }
}
