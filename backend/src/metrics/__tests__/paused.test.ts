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
  return (
    await request(app).post('/api/habit-definitions').send({ userId, name, type: 'custom', positive })
  ).body as HabitDefinition;
}

async function log(habit: HabitDefinition, date: string, data: object = { number: 1 }) {
  const res = await request(app)
    .post('/api/entries')
    .send({ habitDefinitionId: habit.id, userId: habit.userId, date, data });
  expect(res.status).toBe(201);
}

const pause = (habit: HabitDefinition, today = '2026-11-28') =>
  request(app).post(`/api/habit-definitions/${habit.id}/pause`).send({ userId: habit.userId, today });
const resume = (habit: HabitDefinition, today = TODAY) =>
  request(app).post(`/api/habit-definitions/${habit.id}/resume`).send({ userId: habit.userId, today });
const get = async <T>(path: string, userId: number) =>
  (await request(app).get(`/api/metrics/${path}`).query({ userId, today: TODAY })).body as T;

// A Paused Habit (the most logged one) and a paused Negative Habit, plus two
// habits still tracked.
async function setup() {
  const user = await createUser('Alice');
  const reading = await createHabit(user.id, 'Reading');
  const soda = await createHabit(user.id, 'Soda', false);
  await log(reading, '2026-11-25');
  await log(soda, '2026-11-27', { number: 1, amount: 5 });
  const running = await createHabit(user.id, 'Running');
  const smoking = await createHabit(user.id, 'Smoking', false);
  await log(running, '2026-11-26', { number: 40 });
  await log(smoking, '2026-11-26', { number: 1, amount: 99 });
  await pause(running);
  await pause(smoking);
  return { user, reading, soda, running, smoking };
}

describe('metrics set Paused Habits apart', () => {
  it('summary: the cards and the Bad Habit Total Cost leave them out', async () => {
    const { user, reading, running, smoking } = await setup();

    const s = await get<SummaryMetrics>('summary', user.id);

    expect(s.mostRegistered).toEqual({ habitDefinitionId: reading.id, count: 1 });
    expect([running.id, smoking.id]).not.toContain(s.leastRegistered?.habitDefinitionId);
    expect(s.badHabitsTotalCost).toBe(5);
    expect(s.activeHabitsCount).toBe(2);
  });

  it('by-type and by-habit (the Year View) leave their Entries out', async () => {
    const { user, running } = await setup();

    const byHabit = await get<ByHabitMetrics>('by-habit', user.id);
    const byType = await get<ByTypeMetrics>('by-type', user.id);

    const ids = byHabit.weeks.flatMap((w) => w.habits.map((h) => h.habitDefinitionId));
    expect(ids).not.toContain(running.id);
    expect(ids.length).toBeGreaterThan(0);
    // reading 1 + soda 1; the paused 40 + 1 are out
    expect(byType.weeks.reduce((n, w) => n + w.custom, 0)).toBe(2);
  });

  it('weekly (the Journal chart) keeps them, since their Entries stay editable there', async () => {
    const { user, running } = await setup();

    const weekly = await get<WeeklyMetrics>('weekly', user.id);

    const ids = weekly.days.flatMap((d) => d.counts.map((c) => c.habitDefinitionId));
    expect(ids).toContain(running.id);
  });

  it('heatmap: Paused Habits come back separately, not in the main list', async () => {
    const { user, reading, running, smoking } = await setup();

    const h = await get<HeatmapMetrics>('heatmap', user.id);

    const main = h.habits.map((x) => x.habitDefinitionId);
    expect(main).toContain(reading.id);
    expect(main).not.toContain(running.id);
    // Same ordering rule: most recent in-range Entry first, ties by id.
    expect(h.pausedHabits).toEqual([
      { habitDefinitionId: running.id, days: [{ date: '2026-11-26', count: 40 }] },
      { habitDefinitionId: smoking.id, days: [{ date: '2026-11-26', count: 1 }] },
    ]);
  });

  it('heatmap: no pausedHabits without Paused Habits', async () => {
    const user = await createUser('Alice');
    await createHabit(user.id, 'Reading');

    const h = await get<HeatmapMetrics>('heatmap', user.id);

    expect(h.pausedHabits).toEqual([]);
  });

  it('heatmap: an Archived Habit archived while paused is under Archived only', async () => {
    const { user, running } = await setup();
    await request(app).post(`/api/habit-definitions/${running.id}/archive`);

    const h = await get<HeatmapMetrics>('heatmap', user.id);

    expect(h.pausedHabits.map((x) => x.habitDefinitionId)).not.toContain(running.id);
    expect(h.archivedHabits.map((x) => x.habitDefinitionId)).toContain(running.id);
  });

  it('resuming brings the habit and all its Entries back, Paused Days included', async () => {
    const { user, running } = await setup();
    await resume(running);
    // Backfilled on a Paused Day (paused 28, resumed 29).
    await log(running, '2026-11-28', { number: 2 });

    const s = await get<SummaryMetrics>('summary', user.id);
    const h = await get<HeatmapMetrics>('heatmap', user.id);

    expect(s.mostRegistered).toEqual({ habitDefinitionId: running.id, count: 42 });
    expect(h.pausedHabits).not.toContainEqual(expect.objectContaining({ habitDefinitionId: running.id }));
    expect(h.habits.find((x) => x.habitDefinitionId === running.id)!.days).toEqual([
      { date: '2026-11-26', count: 40 },
      { date: '2026-11-28', count: 2 },
    ]);
  });
});
