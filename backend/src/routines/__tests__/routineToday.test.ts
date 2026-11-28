import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import type { HabitDefinition, RoutineToday, User } from '@habitsapp/shared';

const app = createApp();
const TODAY = '2026-11-28';

async function createUser(name: string): Promise<User> {
  return (await request(app).post('/api/users').send({ name })).body as User;
}

async function createHabit(userId: number, name: string): Promise<HabitDefinition> {
  const res = await request(app)
    .post('/api/habit-definitions')
    .send({ userId, name, type: 'custom' });
  return res.body as HabitDefinition;
}

async function logEntry(userId: number, habitDefinitionId: number, date: string) {
  await request(app)
    .post('/api/entries')
    .send({ userId, habitDefinitionId, date, data: {} });
}

async function today(userId: number, day = TODAY): Promise<RoutineToday[]> {
  const res = await request(app).get('/api/routines/today').query({ userId, today: day });
  expect(res.status).toBe(200);
  return res.body as RoutineToday[];
}

async function morning() {
  const user = await createUser('Alice');
  const meditate = await createHabit(user.id, 'Meditate');
  const stretch = await createHabit(user.id, 'Stretch');
  const journal = await createHabit(user.id, 'Journal');
  const res = await request(app)
    .post('/api/routines')
    .send({
      userId: user.id,
      name: 'Morning',
      habitDefinitionIds: [meditate.id, stretch.id, journal.id],
    });
  return { user, meditate, stretch, journal, routine: res.body as { id: number } };
}

describe('GET /routines/today', () => {
  it('rejects without userId', async () => {
    const res = await request(app).get('/api/routines/today');
    expect(res.status).toBe(400);
  });

  it('is empty for a User with no Routines', async () => {
    const user = await createUser('Alice');
    expect(await today(user.id)).toEqual([]);
  });

  it('shows a Routine as not complete with the missing habit', async () => {
    const { user, meditate, stretch, journal, routine } = await morning();
    await logEntry(user.id, meditate.id, TODAY);
    await logEntry(user.id, stretch.id, TODAY);

    expect(await today(user.id)).toEqual([
      {
        routineId: routine.id,
        name: 'Morning',
        complete: false,
        done: [meditate.id, stretch.id],
        missing: [journal.id],
        counts: { [meditate.id]: 1, [stretch.id]: 1, [journal.id]: 0 },
      },
    ]);
  });

  it('shows the Routine complete once every member has an Entry today', async () => {
    const { user, meditate, stretch, journal } = await morning();
    for (const h of [meditate, stretch, journal]) await logEntry(user.id, h.id, TODAY);

    const [row] = await today(user.id);

    expect(row).toMatchObject({ complete: true, missing: [] });
  });

  it('does not count an Entry dated another day', async () => {
    const { user, meditate, stretch, journal } = await morning();
    await logEntry(user.id, meditate.id, TODAY);
    await logEntry(user.id, stretch.id, TODAY);
    await logEntry(user.id, journal.id, '2026-11-27');

    const [row] = await today(user.id);

    expect(row).toMatchObject({ complete: false, missing: [journal.id] });
  });

  it("does not count another User's Entries nor show their Routines", async () => {
    const { user } = await morning();
    const bob = await createUser('Bob');

    expect(await today(bob.id)).toEqual([]);
    expect(await today(user.id)).toHaveLength(1);
  });
});
