// READ MODEL — the Pot and the weekly transfer prompts are never stored: they
// are derived from Entries on every read (ADR 0005, BR-004). One pair of reads
// for every Reward of the User, not one per Reward.
import { and, desc, eq, gte, inArray } from 'drizzle-orm';
import type { ActiveReward, Reward, RewardHistoryItem, TransferPromptStatus } from '@habitsapp/shared';
import {
  computePot,
  isInAccrualWindow,
  lastWeekEarned,
  transferPrompts,
  withTransfers,
  type PotEntry,
} from '@habitsapp/shared/pot';
import { db } from '../../shared/db/index.js';
import {
  entries,
  habitDefinitions,
  rewards,
  rewardTariffHistory,
  rewardTransfers,
  type DbReward,
} from '../../shared/db/schema.js';
import type { Tx } from '../../shared/db/dataVersion.js';
import { cappedPot } from '../domain/Reward.js';

type Client = typeof db | Tx;

// The CHECK constraint guarantees a priced row has both name and price.
export function toReward(row: DbReward): Reward {
  const base = {
    id: row.id,
    userId: row.userId,
    habitDefinitionId: row.habitDefinitionId,
    tariff: row.tariff,
    status: row.status,
    startDate: row.startDate,
    createdAt: row.createdAt,
  };
  return row.kind === 'continuous'
    ? { ...base, kind: 'continuous' }
    : { ...base, kind: 'priced', name: row.name!, price: row.price! };
}

type Derived = {
  derived: number;
  lastWeekEarned: number;
  earningDates: string[];
  previousTariffs: { until: string; tariff: number }[];
  prompts: TransferPromptStatus[];
};

// Derives the Pot and the prompts of each Reward as of `todayFor(reward)`.
// Reads the superseded Tariffs and the Entries of the Rewards' habits in one
// query each.
function deriveRewards(
  client: Client,
  userId: number,
  rows: DbReward[],
  todayFor: (reward: DbReward) => string,
): Map<number, Derived> {
  const result = new Map<number, Derived>();
  if (rows.length === 0) return result;

  const habitIds = rows.flatMap((r) => (r.habitDefinitionId === null ? [] : [r.habitDefinitionId]));
  const earliestStart = rows.reduce((min, r) => (r.startDate < min ? r.startDate : min), rows[0].startDate);

  const tariffRows = client
    .select()
    .from(rewardTariffHistory)
    .where(inArray(rewardTariffHistory.rewardId, rows.map((r) => r.id)))
    .all();
  const previousByReward = new Map<number, { until: string; tariff: number }[]>();
  for (const t of tariffRows) {
    const list = previousByReward.get(t.rewardId) ?? [];
    list.push({ until: t.untilWeek, tariff: t.tariff });
    previousByReward.set(t.rewardId, list);
  }

  const transferRows = client
    .select()
    .from(rewardTransfers)
    .where(inArray(rewardTransfers.rewardId, rows.map((r) => r.id)))
    .all();
  const transfersByReward = new Map<number, { weekStart: string; amount: number }[]>();
  for (const t of transferRows) {
    const list = transfersByReward.get(t.rewardId) ?? [];
    list.push({ weekStart: t.weekStart, amount: t.amount });
    transfersByReward.set(t.rewardId, list);
  }

  const byHabit = new Map<number, PotEntry[]>();
  if (habitIds.length > 0) {
    const entryRows = client
      .select({
        habitDefinitionId: entries.habitDefinitionId,
        date: entries.date,
        recordedOn: entries.recordedOn,
      })
      .from(entries)
      .where(
        and(
          eq(entries.userId, userId),
          inArray(entries.habitDefinitionId, habitIds),
          gte(entries.date, earliestStart),
        ),
      )
      .all();
    for (const e of entryRows) {
      const list = byHabit.get(e.habitDefinitionId) ?? [];
      // NULL recordedOn = no reliable record of when it was logged: counts as in window.
      list.push({ date: e.date, recordedOn: e.recordedOn ?? e.date });
      byHabit.set(e.habitDefinitionId, list);
    }
  }

  for (const r of rows) {
    const previousTariffs = previousByReward.get(r.id) ?? [];
    const habitEntries = byHabit.get(r.habitDefinitionId ?? -1) ?? [];
    const today = todayFor(r);
    const config = { ...r, previousTariffs };
    const transferred = (transfersByReward.get(r.id) ?? []).reduce((sum, t) => sum + t.amount, 0);
    result.set(r.id, {
      // Floored at what was already moved, so achievement, abandonment and the
      // displayed Pot all agree on one figure.
      derived: Math.max(computePot(config, habitEntries, today), transferred),
      lastWeekEarned: lastWeekEarned(config, habitEntries, today),
      earningDates: habitEntries
        .filter((e) => e.date >= r.startDate && isInAccrualWindow(e))
        .map((e) => e.date),
      previousTariffs,
      prompts: withTransfers(
        transferPrompts(config, habitEntries, today, transfersByReward.get(r.id) ?? []),
        transfersByReward.get(r.id) ?? [],
      ),
    });
  }
  return result;
}

// `derived` is the sum of settled Earning Weeks, floored at the total already
// marked as transferred and not yet capped; `pot` is that capped at the price. A
// Reward is achieved once `derived` reaches the price.
export type ActiveRewardPot = ActiveReward & { derived: number };

export function listActiveRewardsWithPot(
  userId: number,
  today: string,
  client: Client = db,
): ActiveRewardPot[] {
  const rows = client
    .select()
    .from(rewards)
    .where(and(eq(rewards.userId, userId), eq(rewards.status, 'active')))
    .orderBy(rewards.id)
    .all();
  const derived = deriveRewards(client, userId, rows, () => today);

  return rows.map((r): ActiveRewardPot => {
    const d = derived.get(r.id)!;
    const { lastWeekEarned: lastWeek, ...rest } = d;
    const pot = cappedPot(d.derived, r.price);
    const reward = toReward(r);
    return reward.kind === 'continuous'
      ? { ...reward, ...rest, pot, lastWeekEarned: lastWeek }
      : { ...reward, ...rest, pot };
  });
}

// Rewards that are no longer active, newest first. Leaving `active` records
// the Pot the Reward ended at; a pre-existing achieved Reward without one ended
// at its price. Their prompts are derived as of the day they closed (or
// `today`, for rows closed before that day was recorded): the amount still to
// move survives the Reward, but a week that settles afterwards adds nothing.
export function listRewardHistory(userId: number, today: string): RewardHistoryItem[] {
  const found = db
    .select({ reward: rewards, currentHabitName: habitDefinitions.name })
    .from(rewards)
    .leftJoin(habitDefinitions, eq(habitDefinitions.id, rewards.habitDefinitionId))
    .where(and(eq(rewards.userId, userId), inArray(rewards.status, ['achieved', 'abandoned'])))
    .orderBy(desc(rewards.id))
    .all();
  const derived = deriveRewards(
    db,
    userId,
    found.map((f) => f.reward),
    (r) => r.closedOn ?? today,
  );

  return found.map(({ reward: r, currentHabitName }) => ({
    ...toReward(r),
    pot: r.finalPot ?? r.price ?? 0,
    habitName: currentHabitName ?? r.habitName,
    prompts: derived.get(r.id)!.prompts,
  }));
}

// The prompts of one Reward of any status, as of the day it closed (or `today`
// while it is still active). Used when marking a transfer.
export function promptsOfReward(
  client: Client,
  reward: DbReward,
  today: string,
): TransferPromptStatus[] {
  return deriveRewards(client, reward.userId, [reward], (r) => r.closedOn ?? today).get(reward.id)!
    .prompts;
}
