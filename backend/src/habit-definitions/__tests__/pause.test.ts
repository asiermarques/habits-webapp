import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import { DrizzleHabitDefinitionRepository } from '../infrastructure/DrizzleHabitDefinitionRepository.js';
import { DrizzleEntryRepository } from '../../entries/infrastructure/DrizzleEntryRepository.js';
import type { HabitDefinition, User } from '@habitsapp/shared';

const app = createApp();

async function createUser(name: string): Promise<User> {
  return (await request(app).post('/api/users').send({ name })).body as User;
}

async function createHabit(userId: number, name: string): Promise<HabitDefinition> {
  return (await request(app).post('/api/habit-definitions').send({ userId, name, type: 'custom' }))
    .body as HabitDefinition;
}

function logEntry(userId: number, habitId: number, date: string) {
  return request(app)
    .post('/api/entries')
    .send({ userId, habitDefinitionId: habitId, date, data: { number: 1 } });
}

const pause = (id: number, userId: number, today = '2026-11-19') =>
  request(app).post(`/api/habit-definitions/${id}/pause`).send({ userId, today });
const resume = (id: number, userId: number, today = '2026-11-23') =>
  request(app).post(`/api/habit-definitions/${id}/resume`).send({ userId, today });

async function list(userId: number): Promise<HabitDefinition[]> {
  return (await request(app).get(`/api/habit-definitions?userId=${userId}`)).body as HabitDefinition[];
}

describe('Pausing and resuming a Habit Definition', () => {
  it('new habits are not paused', async () => {
    const user = await createUser('Alice');
    const running = await createHabit(user.id, 'Running');
    expect(running.paused).toBe(false);
  });

  it('pauses a habit and flags it paused in the list', async () => {
    const user = await createUser('Alice');
    const running = await createHabit(user.id, 'Running');

    const res = await pause(running.id, user.id);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: running.id, paused: true, archived: false });
    expect(await list(user.id)).toMatchObject([{ id: running.id, paused: true }]);
  });

  it('pauses a habit with or without Entries, positive or negative', async () => {
    const user = await createUser('Alice');
    const fastFood = (
      await request(app)
        .post('/api/habit-definitions')
        .send({ userId: user.id, name: 'Fast food', type: 'custom', positive: false })
    ).body as HabitDefinition;
    await logEntry(user.id, fastFood.id, '2026-11-17');

    expect((await pause(fastFood.id, user.id)).status).toBe(200);
  });

  it('resumes a paused habit', async () => {
    const user = await createUser('Alice');
    const running = await createHabit(user.id, 'Running');
    await pause(running.id, user.id);

    const res = await resume(running.id, user.id);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: running.id, paused: false });
  });

  it('can be paused again after resuming', async () => {
    const user = await createUser('Alice');
    const running = await createHabit(user.id, 'Running');
    await pause(running.id, user.id, '2026-11-17');
    await resume(running.id, user.id, '2026-11-18');

    expect((await pause(running.id, user.id, '2026-11-20')).body).toMatchObject({ paused: true });
  });

  it('refuses to pause an already paused habit with 409', async () => {
    const user = await createUser('Alice');
    const running = await createHabit(user.id, 'Running');
    await pause(running.id, user.id);
    expect((await pause(running.id, user.id)).status).toBe(409);
  });

  it('refuses to resume a habit that is not paused with 409', async () => {
    const user = await createUser('Alice');
    const running = await createHabit(user.id, 'Running');
    expect((await resume(running.id, user.id)).status).toBe(409);
  });

  it('refuses to pause an Archived Habit with 409', async () => {
    const user = await createUser('Alice');
    const running = await createHabit(user.id, 'Running');
    await logEntry(user.id, running.id, '2026-11-17');
    await request(app).post(`/api/habit-definitions/${running.id}/archive`);

    expect((await pause(running.id, user.id)).status).toBe(409);
  });

  it("refuses to pause or resume another User's habit with 403", async () => {
    const alice = await createUser('Alice');
    const bob = await createUser('Bob');
    const running = await createHabit(alice.id, 'Running');

    expect((await pause(running.id, bob.id)).status).toBe(403);
    await pause(running.id, alice.id);
    expect((await resume(running.id, bob.id)).status).toBe(403);
  });

  it('returns 404 for an unknown habit', async () => {
    const user = await createUser('Alice');
    expect((await pause(9999, user.id)).status).toBe(404);
  });

  it('rejects a pause without a valid today', async () => {
    const user = await createUser('Alice');
    const running = await createHabit(user.id, 'Running');
    const res = await request(app)
      .post(`/api/habit-definitions/${running.id}/pause`)
      .send({ userId: user.id, today: 'yesterday' });
    expect(res.status).toBe(400);
  });

  it('bumps the data-version token of the User on pause and on resume', async () => {
    const user = await createUser('Alice');
    const running = await createHabit(user.id, 'Running');
    const version = async () =>
      (await request(app).get('/api/sync/version').query({ userId: user.id })).body.version;

    const beforePause = await version();
    await pause(running.id, user.id);
    const afterPause = await version();
    await resume(running.id, user.id);

    expect(afterPause).not.toBe(beforePause);
    expect(await version()).not.toBe(afterPause);
  });

  it('keeps a Paused Habit editable', async () => {
    const user = await createUser('Alice');
    const running = await createHabit(user.id, 'Running');
    await pause(running.id, user.id);

    const res = await request(app).put(`/api/habit-definitions/${running.id}`).send({ name: 'Jogging' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: 'Jogging', paused: true });
  });

  it('can still archive a Paused Habit that has Entries', async () => {
    const user = await createUser('Alice');
    const running = await createHabit(user.id, 'Running');
    await logEntry(user.id, running.id, '2026-11-17');
    await pause(running.id, user.id);

    const res = await request(app).post(`/api/habit-definitions/${running.id}/archive`);

    expect(res.status).toBe(200);
  });

  it('can still delete a Paused Habit completely', async () => {
    const user = await createUser('Alice');
    const running = await createHabit(user.id, 'Running');
    await logEntry(user.id, running.id, '2026-11-17');
    await pause(running.id, user.id);

    expect((await request(app).delete(`/api/habit-definitions/${running.id}`)).status).toBe(204);
  });

  describe('Entries of a Paused Habit', () => {
    it('refuses a new Entry with 409', async () => {
      const user = await createUser('Alice');
      const running = await createHabit(user.id, 'Running');
      await pause(running.id, user.id);

      expect((await logEntry(user.id, running.id, '2026-11-19')).status).toBe(409);
    });

    it('accepts new Entries again once resumed, Paused Days included', async () => {
      const user = await createUser('Alice');
      const running = await createHabit(user.id, 'Running');
      await pause(running.id, user.id, '2026-11-17');
      await resume(running.id, user.id, '2026-11-20');

      expect((await logEntry(user.id, running.id, '2026-11-18')).status).toBe(201);
    });

    it('keeps existing Entries editable and deletable', async () => {
      const user = await createUser('Alice');
      const running = await createHabit(user.id, 'Running');
      const first = (await logEntry(user.id, running.id, '2026-11-17')).body as { id: number };
      const second = (await logEntry(user.id, running.id, '2026-11-18')).body as { id: number };
      await pause(running.id, user.id);

      const edit = await request(app).put(`/api/entries/${first.id}`).send({ data: { number: 3 } });
      const del = await request(app).delete(`/api/entries/${second.id}`);

      expect(edit.status).toBe(200);
      expect(del.status).toBe(204);
    });

    it('keeps existing Entries listed', async () => {
      const user = await createUser('Alice');
      const running = await createHabit(user.id, 'Running');
      const first = (await logEntry(user.id, running.id, '2026-11-17')).body as { id: number };
      await pause(running.id, user.id);

      const entries = await request(app).get('/api/entries').query({ userId: user.id });

      expect(entries.body.items.map((e: { id: number }) => e.id)).toEqual([first.id]);
    });
  });

  describe('Routines', () => {
    const mkRoutine = (userId: number, name: string, ids: number[]) =>
      request(app).post('/api/routines').send({ userId, name, habitDefinitionIds: ids, today: '2026-11-16' });

    it('takes the habit out of its Routines and deletes a Routine left with one habit', async () => {
      const user = await createUser('Alice');
      const a = await createHabit(user.id, 'Running');
      const b = await createHabit(user.id, 'Stretch');
      const c = await createHabit(user.id, 'Journal');
      await mkRoutine(user.id, 'Pair', [a.id, b.id]);
      await mkRoutine(user.id, 'Trio', [a.id, b.id, c.id]);

      await pause(a.id, user.id);

      const routines = await request(app).get('/api/routines').query({ userId: user.id });
      expect(routines.body).toMatchObject([{ name: 'Trio', habitDefinitionIds: [b.id, c.id] }]);
    });

    it("abandons the Reward of a Routine it leaves deleted, keeping the Pot it had reached", async () => {
      const user = await createUser('Alice');
      const a = await createHabit(user.id, 'Running');
      const b = await createHabit(user.id, 'Stretch');
      const routine = (await mkRoutine(user.id, 'Morning', [a.id, b.id])).body as { id: number };
      const reward = await request(app).post('/api/rewards').send({
        userId: user.id,
        routineId: routine.id,
        name: 'Shoes',
        price: 100,
        tariff: 2,
        startDate: '2026-11-09',
      });
      for (const d of ['09', '10', '11', '12']) {
        for (const h of [a, b]) {
          await request(app)
            .post('/api/entries')
            .send({ userId: user.id, habitDefinitionId: h.id, date: `2026-11-${d}`, recordedOn: `2026-11-${d}`, data: { number: 1 } });
        }
      }

      await pause(a.id, user.id, '2026-11-19');

      expect((await request(app).get('/api/routines').query({ userId: user.id })).body).toEqual([]);
      const history = await request(app).get('/api/rewards/history').query({ userId: user.id, today: '2026-11-19' });
      expect(history.body).toMatchObject([{ id: reward.body.id, status: 'abandoned', pot: 8 }]);
    });

    it('does not rejoin any Routine on resume', async () => {
      const user = await createUser('Alice');
      const a = await createHabit(user.id, 'Running');
      const b = await createHabit(user.id, 'Stretch');
      const c = await createHabit(user.id, 'Journal');
      await mkRoutine(user.id, 'Trio', [a.id, b.id, c.id]);
      await pause(a.id, user.id);

      await resume(a.id, user.id);

      const routines = await request(app).get('/api/routines').query({ userId: user.id });
      expect(routines.body).toMatchObject([{ name: 'Trio', habitDefinitionIds: [b.id, c.id] }]);
    });

    it('refuses to add a Paused Habit to a Routine with 409', async () => {
      const user = await createUser('Alice');
      const a = await createHabit(user.id, 'Running');
      const b = await createHabit(user.id, 'Stretch');
      await pause(a.id, user.id);

      expect((await mkRoutine(user.id, 'Pair', [a.id, b.id])).status).toBe(409);
    });

    it('is all-or-nothing: a failure partway leaves the habit unpaused', async () => {
      const user = await createUser('Alice');
      const running = await createHabit(user.id, 'Running');
      const entryRepo = new DrizzleEntryRepository();
      const failing = new DrizzleHabitDefinitionRepository(
        entryRepo,
        { abandonActiveRewardOf: () => {} },
        {
          removeHabitFromRoutines: () => {
            throw new Error('boom');
          },
        },
        entryRepo,
      );

      expect(() => failing.pause(running.id, user.id, '2026-11-19')).toThrow('boom');

      expect(await list(user.id)).toMatchObject([{ id: running.id, paused: false }]);
    });
  });
});
