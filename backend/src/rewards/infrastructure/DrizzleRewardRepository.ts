import { and, eq } from 'drizzle-orm';
import { db } from '../../shared/db/index.js';
import { rewards, rewardTariffHistory, rewardTransfers, type DbReward } from '../../shared/db/schema.js';
import { bumpDataVersion, userScope, type Tx } from '../../shared/db/dataVersion.js';
import { weekStartOf } from '@habitsapp/shared/pot';
import {
  assertCanAttachReward,
  assertCanChange,
  assertOwner,
  cappedPot,
  hasReachedPrice,
  pickPromptToMark,
  planRewardEdit,
  type Reward,
  type RewardPatch,
} from '../domain/Reward.js';
import { listActiveRewardsWithPot, promptsOfReward } from '../queries/listRewardsWithPot.js';
import {
  RewardHabitForbiddenError,
  RewardHabitNotFoundError,
  RewardNotFoundError,
} from '../domain/errors.js';
import type { HabitRewardsPort } from '../../habit-definitions/infrastructure/RewardsPort.js';
import type {
  HabitLookup,
  InsertRewardInput,
  RewardRepository,
} from '../domain/RewardRepository.js';

function toReward(row: DbReward): Reward {
  return {
    id: row.id,
    userId: row.userId,
    habitDefinitionId: row.habitDefinitionId,
    name: row.name,
    price: row.price,
    tariff: row.tariff,
    status: row.status,
    startDate: row.startDate,
    createdAt: row.createdAt,
  };
}

export class DrizzleRewardRepository implements RewardRepository, HabitRewardsPort {
  constructor(private readonly habits: HabitLookup) {}

  insert(input: InsertRewardInput): Reward {
    return db.transaction((tx) => {
      const habit = this.habits.findById(input.habitDefinitionId);
      if (!habit) throw new RewardHabitNotFoundError(input.habitDefinitionId);
      if (habit.userId !== input.userId) throw new RewardHabitForbiddenError();

      const activeOnHabit = tx
        .select()
        .from(rewards)
        .where(
          and(eq(rewards.habitDefinitionId, habit.id), eq(rewards.status, 'active')),
        )
        .all().length;
      assertCanAttachReward(habit, activeOnHabit);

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
          finalPot: cappedPot(current.derived, current.price),
          closedOn: today,
        })
        .where(eq(rewards.id, id))
        .returning()
        .get();
      bumpDataVersion(tx, userScope(userId));
      return toReward(updated);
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
        finalPot: cappedPot(current.derived, current.price),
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

  private loadOwned(tx: Tx, id: number, userId: number): DbReward {
    const row = tx.select().from(rewards).where(eq(rewards.id, id)).get();
    if (!row) throw new RewardNotFoundError(id);
    assertCanChange(row, userId);
    return row;
  }

  settleAchieved(userId: number, today: string): number[] {
    return db.transaction((tx) => {
      const active = listActiveRewardsWithPot(userId, today, tx);
      const reached = active.filter((r) => hasReachedPrice(r.derived, r.price)).map((r) => r.id);
      if (reached.length === 0) return [];

      // An achieved Reward ends at its price: the Pot is capped there.
      for (const r of active.filter((a) => reached.includes(a.id))) {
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
