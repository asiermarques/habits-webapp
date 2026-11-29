import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import type {
  ByHabitMetrics,
  ByTypeMetrics,
  HabitDefinition,
  HeatmapMetrics,
  SummaryMetrics,
  User,
  WeeklyMetrics,
} from '@habitsapp/shared';

const app = createApp();
const TODAY = '2026-11-29';

async function createUser(name: string): Promise<User> {
  return (await request(app).post('/api/users').send({ name })).body as User;
}

async function createHabit(userId: number, name: string, positive = true): Promise<HabitDefinition> {
  const res = await request(app)
    .post('/api/habit-definitions')
    .send({ userId, name, type: 'custom', positive });
  return res.body as HabitDefinition;
}

async function log(habit: HabitDefinition, date: string, data: object = { number: 1 }) {
  const res = await request(app)
    .post('/api/entries')
    .send({ habitDefinitionId: habit.id, userId: habit.userId, date, data });
  expect(res.status).toBe(201);
}

const archive = (habit: HabitDefinition) => request(app).post(`/api/habit-definitions/${habit.id}/archive`);
const get = async <T>(path: string, userId: number) =>
  (await request(app).get(`/api/metrics/${path}`).query({ userId, today: TODAY })).body as T;

// An Archived Habit with Entries in the last 30 days plus two habits that stay active.
async function setup() {
  const user = await createUser('Alice');
  const reading = await createHabit(user.id, 'Reading');
  const cooking = await createHabit(user.id, 'Cooking');
  const soda = await createHabit(user.id, 'Soda', false);
  await log(reading, '2026-11-25');
  await log(cooking, '2026-11-26', { number: 2 });
  await log(soda, '2026-11-27', { number: 1, amount: 5 });
  const retired = await createHabit(user.id, 'Retired');
  const retiredBad = await createHabit(user.id, 'Old vice', false);
  await log(retired, '2026-11-28', { number: 40 });
  await log(retiredBad, '2026-11-28', { number: 1, amount: 99 });
  await archive(retired);
  await archive(retiredBad);
  return { user, reading, cooking, soda, retired, retiredBad };
}

describe('metrics ignore Archived Habits', () => {
  it('summary: cards and Bad Habit Total Cost leave them out', async () => {
    const { user, cooking, retired, retiredBad } = await setup();

    const s = await get<SummaryMetrics>('summary', user.id);

    expect(s.mostRegistered).toEqual({ habitDefinitionId: cooking.id, count: 2 });
    expect(s.leastRegistered?.habitDefinitionId).not.toBe(retired.id);
    expect(s.leastRegistered?.habitDefinitionId).not.toBe(retiredBad.id);
    expect(s.badHabitsTotalCost).toBe(5);
    expect(s.activeHabitsCount).toBe(3);
  });

  it('weekly (Home chart), by-type and by-habit leave their Entries out', async () => {
    const { user, retired } = await setup();

    const weekly = await get<WeeklyMetrics>('weekly', user.id);
    const byHabit = await get<ByHabitMetrics>('by-habit', user.id);
    const byType = await get<ByTypeMetrics>('by-type', user.id);

    const ids = [
      ...weekly.days.flatMap((d) => d.counts.map((c) => c.habitDefinitionId)),
      ...byHabit.weeks.flatMap((w) => w.habits.map((h) => h.habitDefinitionId)),
    ];
    expect(ids).not.toContain(retired.id);
    expect(ids.length).toBeGreaterThan(0);
    const customTotal = byType.weeks.reduce((n, w) => n + w.custom, 0);
    // reading 1 + cooking 2 + soda 1; the archived 40 + 1 are out
    expect(customTotal).toBe(4);
  });

  it('heatmap: archived habits come back separately, not in the main list', async () => {
    const { user, reading, retired, retiredBad } = await setup();

    const h = await get<HeatmapMetrics>('heatmap', user.id);

    const main = h.habits.map((x) => x.habitDefinitionId);
    expect(main).toContain(reading.id);
    expect(main).not.toContain(retired.id);
    expect(h.archivedHabits.map((x) => x.habitDefinitionId).sort()).toEqual(
      [retired.id, retiredBad.id].sort(),
    );
    expect(h.archivedHabits.find((x) => x.habitDefinitionId === retired.id)!.days).toEqual([
      { date: '2026-11-28', count: 40 },
    ]);
  });

  it('heatmap: an Archived Habit whose Entries are older than the range has an empty grid', async () => {
    const user = await createUser('Alice');
    const old = await createHabit(user.id, 'Old');
    await log(old, '2020-01-01');
    await archive(old);

    const h = await get<HeatmapMetrics>('heatmap', user.id);

    expect(h.archivedHabits).toEqual([{ habitDefinitionId: old.id, days: [] }]);
  });

  it('heatmap: no archivedHabits without Archived Habits, and only the User\'s own', async () => {
    const user = await createUser('Alice');
    await createHabit(user.id, 'Reading');
    const other = await createUser('Bob');
    const theirs = await createHabit(other.id, 'Theirs');
    await log(theirs, '2026-11-28');
    await archive(theirs);

    const h = await get<HeatmapMetrics>('heatmap', user.id);

    expect(h.archivedHabits).toEqual([]);
    expect(h.habits.map((x) => x.habitDefinitionId)).not.toContain(theirs.id);
  });
});
