// READ MODEL — the Pot and the weekly transfer prompts are never stored: they
// are derived from Entries on every read (ADR 0005, BR-004). One pair of reads
// for every Reward of the User, not one per Reward.
import { and, asc, desc, eq, gte, inArray } from 'drizzle-orm';
import type { ActiveReward, ActiveRewardRoutine, Reward, RewardHistoryItem, TransferPromptStatus } from '@habitsapp/shared';
import {
  computePot,
  isInAccrualWindow,
  isPausedDay,
  lastWeekEarned,
  transferPrompts,
  withTransfers,
  type PausePeriod,
  type PotEntry,
} from '@habitsapp/shared/pot';
import {
  routineCompleteEntries,
  type MembershipChange,
} from '@habitsapp/shared/routine';
import { db } from '../../shared/db/index.js';
import {
  entries,
  habitDefinitions,
  habitPauses,
  routineHabits,
  routineMembershipHistory,
  routines,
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
    routineId: row.routineId,
    tariff: row.tariff,
    status: row.status,
    startDate: row.startDate,
    createdAt: row.createdAt,
  };
  return row.kind === 'continuous'
    ? { ...base, kind: 'continuous' }
    : { ...base, kind: 'priced', name: row.name!, price: row.price! };
}

// What the settlement of a Routine Reward judges its days with: the members now
// and the sets they replaced (BR-005). For a Routine that was deleted, the
// snapshot taken when its Reward was closed.
type RoutineMembers = { id: number | null; name: string; members: number[]; previous: MembershipChange[] };

export type RoutineSnapshot = { habitIds: number[]; previous: MembershipChange[] };

function loadRoutineMembers(client: Client, rows: DbReward[]): Map<number, RoutineMembers> {
  const result = new Map<number, RoutineMembers>();
  const ids = [...new Set(rows.flatMap((r) => (r.routineId === null ? [] : [r.routineId])))];
  if (ids.length > 0) {
    const names = new Map(
      client.select().from(routines).where(inArray(routines.id, ids)).all().map((r) => [r.id, r.name]),
    );
    const members = new Map<number, number[]>();
    for (const m of client
      .select()
      .from(routineHabits)
      .where(inArray(routineHabits.routineId, ids))
      .orderBy(asc(routineHabits.position))
      .all()) {
      members.set(m.routineId, [...(members.get(m.routineId) ?? []), m.habitDefinitionId]);
    }
    const previous = new Map<number, Map<string, number[]>>();
    for (const h of client
      .select()
      .from(routineMembershipHistory)
      .where(inArray(routineMembershipHistory.routineId, ids))
      .all()) {
      const byWeek = previous.get(h.routineId) ?? new Map<string, number[]>();
      byWeek.set(h.untilWeek, [...(byWeek.get(h.untilWeek) ?? []), h.habitDefinitionId]);
      previous.set(h.routineId, byWeek);
    }
    for (const r of rows) {
      if (r.routineId === null || !names.has(r.routineId)) continue;
      result.set(r.id, {
        id: r.routineId,
        name: names.get(r.routineId)!,
        members: members.get(r.routineId) ?? [],
        previous: [...(previous.get(r.routineId) ?? [])].map(([until, habitIds]) => ({ until, habitIds })),
      });
    }
  }
  // A closed Reward whose Routine was deleted keeps judging with its snapshot.
  for (const r of rows) {
    if (result.has(r.id) || r.routineSnapshot === null) continue;
    const snap = JSON.parse(r.routineSnapshot) as RoutineSnapshot;
    result.set(r.id, { id: null, name: r.routineName ?? '', members: snap.habitIds, previous: snap.previous });
  }
  return result;
}

// The snapshot to keep on a Reward when its Routine is about to be deleted.
export function snapshotOfRoutine(client: Client, routineId: number): RoutineSnapshot {
  const fake = { id: -1, routineId, routineSnapshot: null } as DbReward;
  const m = loadRoutineMembers(client, [fake]).get(-1);
  return { habitIds: m?.members ?? [], previous: m?.previous ?? [] };
}

type Derived = {
  routine?: ActiveRewardRoutine;
  habitEarningDates?: Record<number, string[]>;
  derived: number;
  lastWeekEarned: number;
  earningDates: string[];
  previousTariffs: { until: string; tariff: number }[];
  pauses: PausePeriod[];
  prompts: TransferPromptStatus[];
};

// The pause history of the given habits, oldest first (requirement 006).
function loadPauses(client: Client, habitIds: readonly number[]): Map<number, PausePeriod[]> {
  const result = new Map<number, PausePeriod[]>();
  if (habitIds.length === 0) return result;
  for (const p of client
    .select()
    .from(habitPauses)
    .where(inArray(habitPauses.habitDefinitionId, [...habitIds]))
    .orderBy(asc(habitPauses.pausedOn), asc(habitPauses.id))
    .all()) {
    const list = result.get(p.habitDefinitionId) ?? [];
    list.push({ pausedOn: p.pausedOn, resumedOn: p.resumedOn });
    result.set(p.habitDefinitionId, list);
  }
  return result;
}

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

  const routineOf = loadRoutineMembers(client, rows);
  const habitIds = [
    ...new Set([
      ...rows.flatMap((r) => (r.habitDefinitionId === null ? [] : [r.habitDefinitionId])),
      ...[...routineOf.values()].flatMap((m) => [...m.members, ...m.previous.flatMap((p) => p.habitIds)]),
    ]),
  ];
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

  // Only a habit Reward has Paused Days: a Paused Habit has left its Routines.
  const pausesByHabit = loadPauses(
    client,
    rows.flatMap((r) => (r.habitDefinitionId === null ? [] : [r.habitDefinitionId])),
  );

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
    const routine = routineOf.get(r.id);
    const today = todayFor(r);
    const pauses = r.routineId === null ? (pausesByHabit.get(r.habitDefinitionId ?? -1) ?? []) : [];
    const config = { ...r, previousTariffs, pauses };
    const marked = transfersByReward.get(r.id) ?? [];
    const transferred = marked.reduce((sum, t) => sum + t.amount, 0);

    // A habit Reward judges the habit's Entries; a Routine Reward judges the
    // synthetic Routine Complete Days derived from its members' Entries, so the
    // one settlement in `shared/` serves both (BR-003).
    let potEntries: PotEntry[];
    let earningDates: string[];
    let routineExtras: Pick<Derived, 'routine' | 'habitEarningDates'> = {};
    if (routine) {
      const all = [...new Set([...routine.members, ...routine.previous.flatMap((p) => p.habitIds)])];
      const entriesByHabit = new Map(all.map((id) => [id, byHabit.get(id) ?? []]));
      potEntries = routineCompleteEntries({
        members: routine.members,
        previous: routine.previous,
        startDate: r.startDate,
        entriesByHabit,
      });
      earningDates = potEntries.map((e) => e.date);
      routineExtras = {
        routine: {
          id: routine.id ?? -1,
          name: routine.name,
          habitDefinitionIds: routine.members,
          previousMembers: routine.previous.map((p) => ({ until: p.until, habitIds: [...p.habitIds] })),
        },
        habitEarningDates: Object.fromEntries(
          all.map((id) => [
            id,
            (byHabit.get(id) ?? [])
              .filter((e) => e.date >= r.startDate && isInAccrualWindow(e))
              .map((e) => e.date)
              .sort(),
          ]),
        ),
      };
    } else {
      potEntries = byHabit.get(r.habitDefinitionId ?? -1) ?? [];
      // Entries on Paused Days are left out: they can never earn, so the client
      // overlay starts from the same Complete Days as the server.
      earningDates = potEntries
        .filter((e) => e.date >= r.startDate && isInAccrualWindow(e) && !isPausedDay(config, e.date))
        .map((e) => e.date);
    }

    result.set(r.id, {
      ...routineExtras,
      // Floored at what was already moved, so achievement, abandonment and the
      // displayed Pot all agree on one figure.
      derived: Math.max(computePot(config, potEntries, today), transferred),
      lastWeekEarned: lastWeekEarned(config, potEntries, today),
      earningDates,
      previousTariffs,
      pauses,
      prompts: withTransfers(transferPrompts(config, potEntries, today, marked), marked),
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
    .select({
      reward: rewards,
      currentHabitName: habitDefinitions.name,
      currentRoutineName: routines.name,
    })
    .from(rewards)
    .leftJoin(habitDefinitions, eq(habitDefinitions.id, rewards.habitDefinitionId))
    .leftJoin(routines, eq(routines.id, rewards.routineId))
    .where(and(eq(rewards.userId, userId), inArray(rewards.status, ['achieved', 'abandoned'])))
    .orderBy(desc(rewards.id))
    .all();
  const derived = deriveRewards(
    db,
    userId,
    found.map((f) => f.reward),
    (r) => r.closedOn ?? today,
  );

  return found.map(({ reward: r, currentHabitName, currentRoutineName }) => ({
    ...toReward(r),
    pot: r.finalPot ?? r.price ?? 0,
    habitName: currentHabitName ?? r.habitName,
    routineName: currentRoutineName ?? r.routineName,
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
