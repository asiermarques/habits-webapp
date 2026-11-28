import { and, eq, inArray, or } from 'drizzle-orm';
import { db } from '../../shared/db/index.js';
import { rewards, rewardTariffHistory, rewardTransfers, type DbReward } from '../../shared/db/schema.js';
import { bumpDataVersion, userScope, type Tx } from '../../shared/db/dataVersion.js';
import { weekStartOf } from '@habitsapp/shared/pot';
import {
  assertCanAttachReward,
  assertCanChange,
  assertCanSwitchToContinuous,
  assertOwner,
  cappedPot,
  hasReachedPrice,
  pickPromptToMark,
  planRewardEdit,
  type Reward,
  type RewardPatch,
} from '../domain/Reward.js';
import {
  listActiveRewardsWithPot,
  promptsOfReward,
  snapshotOfRoutine,
  toReward,
} from '../queries/listRewardsWithPot.js';
import {
  HabitAlreadyCoveredError,
  RewardHabitForbiddenError,
  RewardHabitNotFoundError,
  RewardNotFoundError,
  RewardRoutineForbiddenError,
  RewardTargetMissingError,
  RewardRoutineNotFoundError,
} from '../domain/errors.js';
import type { RoutineRewardsPort } from '../../routines/infrastructure/RewardsPort.js';
import type { HabitRewardsPort } from '../../habit-definitions/infrastructure/RewardsPort.js';
import type {
  HabitLookup,
  InsertRewardInput,
  RewardRepository,
  RoutineLookup,
} from '../domain/RewardRepository.js';

export class DrizzleRewardRepository
  implements RewardRepository, HabitRewardsPort, RoutineRewardsPort
{
  constructor(
    private readonly habits: HabitLookup,
    private readonly routines: RoutineLookup,
  ) {}

  insert(input: InsertRewardInput): Reward {
    return db.transaction((tx) => {
      if (input.routineId !== undefined) {
        const routine = this.routines.findById(input.routineId);
        if (!routine) throw new RewardRoutineNotFoundError(input.routineId);
        if (routine.userId !== input.userId) throw new RewardRoutineForbiddenError();
        // BR-004: neither the Routine nor any of its habits may be covered already.
        this.assertNotCovered(tx, routine.habitDefinitionIds, [routine.id]);
      } else {
        if (input.habitDefinitionId === undefined) throw new RewardTargetMissingError();
        const habit = this.habits.findById(input.habitDefinitionId);
        if (!habit) throw new RewardHabitNotFoundError(input.habitDefinitionId);
        if (habit.userId !== input.userId) throw new RewardHabitForbiddenError();
        assertCanAttachReward(habit, 0);
        this.assertNotCovered(tx, [habit.id], []);
      }

      const inserted = tx.insert(rewards).values(input).returning().get();
      bumpDataVersion(tx, userScope(input.userId));
      return toReward(inserted);
    });
  }

  update(id: number, userId: number, patch: RewardPatch, today: string): Reward {
    return db.transaction((tx) => {
      const row = this.loadOwned(tx, id, userId);
      const current = listActiveRewardsWithPot(userId, today, tx).find((r) => r.id === id)!;
      const plan = planRewardEdit(row, patch, current.derived);

      // The Tariff being replaced still applies to every week that starts before
      // this week's Monday (they have settled). A second change in the same week
      // must not overwrite it with the intermediate value.
      if (plan.tariffChanged) {
        tx.insert(rewardTariffHistory)
          .values({ rewardId: id, untilWeek: weekStartOf(today), tariff: row.tariff })
          .onConflictDoNothing()
          .run();
      }

      const updated = tx
        .update(rewards)
        .set({
          kind: plan.kind,
          name: plan.name,
          price: plan.price,
          tariff: plan.tariff,
          ...(plan.achieved && {
            status: 'achieved' as const,
            finalPot: plan.price,
            closedOn: today,
          }),
        })
        .where(eq(rewards.id, id))
        .returning()
        .get();
      bumpDataVersion(tx, userScope(userId));
      return toReward(updated);
    });
  }

  abandon(id: number, userId: number, today: string): Reward {
    return db.transaction((tx) => {
      this.loadOwned(tx, id, userId);
      const current = listActiveRewardsWithPot(userId, today, tx).find((r) => r.id === id)!;

      const updated = tx
        .update(rewards)
        .set({
          status: 'abandoned',
          finalPot: cappedPot(current.derived, current.kind === 'priced' ? current.price : null),
          closedOn: today,
        })
        .where(eq(rewards.id, id))
        .returning()
        .get();
      bumpDataVersion(tx, userScope(userId));
      return toReward(updated);
    });
  }

  switchToContinuous(id: number, userId: number, tariff: number, today: string): Reward {
    return db.transaction((tx) => {
      const row = this.loadOwned(tx, id, userId);
      assertCanSwitchToContinuous(row);
      const current = listActiveRewardsWithPot(userId, today, tx).find((r) => r.id === id)!;

      // A Pot that already reached the price but was not yet recorded closes as
      // achieved (capped at the price), not abandoned (ADR 0006, OQ-001).
      const reached = current.kind === 'priced' && hasReachedPrice(current.derived, current.price);
      tx.update(rewards)
        .set(
          reached
            ? { status: 'achieved', finalPot: row.price!, closedOn: today }
            : {
                status: 'abandoned',
                finalPot: cappedPot(current.derived, row.price),
                closedOn: today,
              },
        )
        .where(eq(rewards.id, id))
        .run();

      const inserted = tx
        .insert(rewards)
        .values({
          kind: 'continuous',
          userId,
          habitDefinitionId: row.habitDefinitionId,
          routineId: row.routineId,
          tariff,
          startDate: today,
        })
        .returning()
        .get();
      bumpDataVersion(tx, userScope(userId));
      return toReward(inserted);
    });
  }

  // Called by the habit-definitions adapter inside its own transaction when a
  // habit can no longer carry a Reward. The final Pot is derived as of the
  // server's UTC day: there is no client `today` on a habit edit, and a day of
  // skew can only matter at a Monday settlement boundary.
  abandonActiveRewardOf(
    tx: Tx,
    habit: { id: number; userId: number; name: string },
    options: { keepHabitName?: boolean } = {},
  ): void {
    const today = new Date().toISOString().slice(0, 10);
    const current = listActiveRewardsWithPot(habit.userId, today, tx).find(
      (r) => r.habitDefinitionId === habit.id,
    );
    if (!current) return;

    tx.update(rewards)
      .set({
        status: 'abandoned',
        finalPot: cappedPot(current.derived, current.kind === 'priced' ? current.price : null),
        closedOn: today,
        ...(options.keepHabitName && { habitName: habit.name }),
      })
      .where(eq(rewards.id, current.id))
      .run();
    // The habit write that called this bumps the same scope in this transaction.
  }

  markTransferred(id: number, userId: number, weekStart: string, today: string) {
    return db.transaction((tx) => {
      const row = tx.select().from(rewards).where(eq(rewards.id, id)).get();
      if (!row) throw new RewardNotFoundError(id);
      assertOwner(row, userId);

      const prompt = pickPromptToMark(promptsOfReward(tx, row, today), weekStart);
      tx.insert(rewardTransfers)
        .values({ rewardId: id, weekStart: prompt.weekStart, amount: prompt.amount })
        .run();
      bumpDataVersion(tx, userScope(userId));
      return prompt;
    });
  }

  // BR-004: throws when an active Reward already covers one of `habitIds`,
  // either on the habit itself or on a Routine that includes it, or sits on one
  // of `routineIds`. `ignoreRewardId` lets an edit skip the Reward it is about.
  private assertNotCovered(
    tx: Tx,
    habitIds: readonly number[],
    routineIds: readonly number[],
    ignoreRewardId?: number,
  ): void {
    const viaRoutines = [...new Set([...routineIds, ...this.routines.routineIdsContainingAny(habitIds)])];
    const conditions = [
      habitIds.length > 0 ? inArray(rewards.habitDefinitionId, [...habitIds]) : undefined,
      viaRoutines.length > 0 ? inArray(rewards.routineId, viaRoutines) : undefined,
    ].filter((c) => c !== undefined);
    if (conditions.length === 0) return;
    const covering = tx
      .select()
      .from(rewards)
      .where(and(eq(rewards.status, 'active'), or(...conditions)))
      .all()
      .find((r) => r.id !== ignoreRewardId);
    if (covering) {
      throw new HabitAlreadyCoveredError(covering.kind === 'priced' ? covering.name! : 'continuous');
    }
  }

  // Called by the routines adapter inside its transaction (BR-005): throws when
  // the Routine has an active Reward and one of the habits being added is
  // already covered by another active Reward.
  assertCanAddHabits(
    tx: Tx,
    routine: { id: number },
    addedHabitIds: readonly number[],
  ): void {
    const own = tx
      .select()
      .from(rewards)
      .where(and(eq(rewards.routineId, routine.id), eq(rewards.status, 'active')))
      .get();
    if (!own || addedHabitIds.length === 0) return;
    this.assertNotCovered(tx, addedHabitIds, [], own.id);
  }

  // Called by the routines adapter when a Routine is about to be deleted
  // (BR-007): abandons its active Reward in the same transaction, recording the
  // Pot it had reached and snapshotting the Routine's name and members so the
  // history can still name it and derive its prompts.
  abandonActiveRewardOfRoutine(
    tx: Tx,
    routine: { id: number; userId: number; name: string },
    today: string = new Date().toISOString().slice(0, 10),
  ): void {
    const current = listActiveRewardsWithPot(routine.userId, today, tx).find(
      (r) => r.routineId === routine.id,
    );
    // Closed Rewards of the Routine keep its name and members too.
    const snapshot = JSON.stringify(snapshotOfRoutine(tx, routine.id));
    tx.update(rewards)
      .set({ routineName: routine.name, routineSnapshot: snapshot })
      .where(eq(rewards.routineId, routine.id))
      .run();
    if (!current) return;
    tx.update(rewards)
      .set({
        status: 'abandoned',
        finalPot: cappedPot(current.derived, current.kind === 'priced' ? current.price : null),
        closedOn: today,
      })
      .where(eq(rewards.id, current.id))
      .run();
  }

  private loadOwned(tx: Tx, id: number, userId: number): DbReward {
    const row = tx.select().from(rewards).where(eq(rewards.id, id)).get();
    if (!row) throw new RewardNotFoundError(id);
    assertCanChange(row, userId);
    return row;
  }

  settleAchieved(userId: number, today: string): number[] {
    return db.transaction((tx) => {
      const active = listActiveRewardsWithPot(userId, today, tx);
      // A Continuous Reward has no price and is never achieved.
      const priced = active.filter((r) => r.kind === 'priced');
      const reached = priced.filter((r) => hasReachedPrice(r.derived, r.price)).map((r) => r.id);
      if (reached.length === 0) return [];

      // An achieved Reward ends at its price: the Pot is capped there.
      for (const r of priced.filter((a) => reached.includes(a.id))) {
        tx.update(rewards)
          .set({ status: 'achieved', finalPot: r.price, closedOn: today })
          .where(eq(rewards.id, r.id))
          .run();
      }
      bumpDataVersion(tx, userScope(userId));
      return reached;
    });
  }
}
