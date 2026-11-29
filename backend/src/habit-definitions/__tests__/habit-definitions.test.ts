import { describe, it, expect } from 'vitest';
import { DrizzleHabitDefinitionRepository } from '../infrastructure/DrizzleHabitDefinitionRepository.js';
import { DrizzleEntryRepository } from '../../entries/infrastructure/DrizzleEntryRepository.js';
import request from 'supertest';
import { createApp } from '../../app.js';
import { seedHabitDefinitionsForUser } from '../seed.js';
import { POSITIVE_COLORS, NEGATIVE_COLOR, CURATED_COLORS } from '../domain/Color.js';
import type { HabitDefinition, User } from '@habitsapp/shared';

const app = createApp();

async function createUser(name: string): Promise<User> {
  const res = await request(app).post('/api/users').send({ name });
  return res.body as User;
}

async function createHabit(
  userId: number,
  body: { name: string; type: string; positive?: boolean },
): Promise<HabitDefinition> {
  const res = await request(app).post('/api/habit-definitions').send({ userId, ...body });
  return res.body as HabitDefinition;
}

describe('Habit Definitions API', () => {
  describe('GET /habit-definitions', () => {
    it('rejects without userId', async () => {
      const res = await request(app).get('/api/habit-definitions');
      expect(res.status).toBe(400);
    });

    it('returns an empty list initially for a user', async () => {
      const user = await createUser('Alice');
      const res = await request(app).get(`/api/habit-definitions?userId=${user.id}`);
      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
    });

    it('scopes habits to the requested user', async () => {
      const alice = await createUser('Alice');
      const bob = await createUser('Bob');
      await createHabit(alice.id, { name: 'Running', type: 'workout' });
      await createHabit(bob.id, { name: 'Reading', type: 'custom' });

      const aliceList = (await request(app).get(`/api/habit-definitions?userId=${alice.id}`))
        .body as HabitDefinition[];
      const bobList = (await request(app).get(`/api/habit-definitions?userId=${bob.id}`))
        .body as HabitDefinition[];

      expect(aliceList.map((h) => h.name)).toEqual(['Running']);
      expect(bobList.map((h) => h.name)).toEqual(['Reading']);
    });
  });

  describe('POST /habit-definitions', () => {
    it('rejects without userId', async () => {
      const res = await request(app)
        .post('/api/habit-definitions')
        .send({ name: 'Running', type: 'workout' });
      expect(res.status).toBe(400);
    });

    it('returns 404 when userId does not exist', async () => {
      const res = await request(app)
        .post('/api/habit-definitions')
        .send({ userId: 9999, name: 'Running', type: 'workout' });
      expect(res.status).toBe(404);
    });

    it('creates a workout habit forced to positive=true', async () => {
      const user = await createUser('Alice');
      const res = await request(app)
        .post('/api/habit-definitions')
        .send({ userId: user.id, name: 'Running', type: 'workout', positive: false });

      expect(res.status).toBe(201);
      expect(res.body.userId).toBe(user.id);
      expect(res.body.type).toBe('workout');
      expect(res.body.positive).toBe(true);
      expect(res.body.color).toBe(POSITIVE_COLORS[0]);
    });

    it('creates a writing habit always positive', async () => {
      const user = await createUser('Alice');
      const res = await createHabit(user.id, { name: 'Journal', type: 'writing' });
      expect(res.positive).toBe(true);
    });

    it('creates a custom habit honoring the positive flag', async () => {
      const user = await createUser('Alice');
      const positive = await createHabit(user.id, { name: 'Reading', type: 'custom', positive: true });
      const negative = await createHabit(user.id, { name: 'Junk food', type: 'custom', positive: false });

      expect(positive.positive).toBe(true);
      expect(positive.color).toBe(POSITIVE_COLORS[0]);
      expect(negative.positive).toBe(false);
      expect(negative.color).toBe(NEGATIVE_COLOR);
    });

    it('rotates positive colors per user (negatives never consume the palette)', async () => {
      const user = await createUser('Alice');
      const a = await createHabit(user.id, { name: 'A', type: 'custom', positive: true });
      await createHabit(user.id, { name: 'Bad', type: 'custom', positive: false });
      const c = await createHabit(user.id, { name: 'C', type: 'custom', positive: true });

      expect(a.color).toBe(POSITIVE_COLORS[0]);
      expect(c.color).toBe(POSITIVE_COLORS[1]);
    });

    it('rotates colors independently for each user', async () => {
      const alice = await createUser('Alice');
      const bob = await createUser('Bob');

      const a = await createHabit(alice.id, { name: 'A', type: 'custom', positive: true });
      const b = await createHabit(bob.id, { name: 'B', type: 'custom', positive: true });

      expect(a.color).toBe(POSITIVE_COLORS[0]);
      expect(b.color).toBe(POSITIVE_COLORS[0]);
    });

    it('rejects empty names', async () => {
      const user = await createUser('Alice');
      const r = await request(app)
        .post('/api/habit-definitions')
        .send({ userId: user.id, name: '   ', type: 'custom' });
      expect(r.status).toBe(400);
    });

    it('rejects unknown types', async () => {
      const user = await createUser('Alice');
      const r = await request(app)
        .post('/api/habit-definitions')
        .send({ userId: user.id, name: 'X', type: 'cardio' });
      expect(r.status).toBe(400);
    });

    it('rejects names longer than 100 characters', async () => {
      const user = await createUser('Alice');
      const r = await request(app)
        .post('/api/habit-definitions')
        .send({ userId: user.id, name: 'a'.repeat(101), type: 'custom' });
      expect(r.status).toBe(400);
    });
  });

  describe('PUT /habit-definitions/:id', () => {
    it('updates the name', async () => {
      const user = await createUser('Alice');
      const habit = await createHabit(user.id, { name: 'Reading', type: 'custom' });
      const res = await request(app).put(`/api/habit-definitions/${habit.id}`).send({ name: 'Books' });
      expect(res.status).toBe(200);
      expect(res.body.name).toBe('Books');
    });

    it('toggles positive on a custom habit (no entries yet, so type changes are allowed)', async () => {
      const user = await createUser('Alice');
      const habit = await createHabit(user.id, { name: 'Reading', type: 'custom', positive: true });
      const res = await request(app).put(`/api/habit-definitions/${habit.id}`).send({ positive: false });
      expect(res.body.positive).toBe(false);
    });

    it('forces positive back to true when changing type to workout/writing', async () => {
      const user = await createUser('Alice');
      const habit = await createHabit(user.id, { name: 'Reading', type: 'custom', positive: false });
      const res = await request(app).put(`/api/habit-definitions/${habit.id}`).send({ type: 'workout' });
      expect(res.body.type).toBe('workout');
      expect(res.body.positive).toBe(true);
    });

    it('returns 404 for an unknown id', async () => {
      const res = await request(app).put('/api/habit-definitions/9999').send({ name: 'Ghost' });
      expect(res.status).toBe(404);
    });
  });

  describe('DELETE /habit-definitions/:id', () => {
    it('deletes a habit definition', async () => {
      const user = await createUser('Alice');
      const habit = await createHabit(user.id, { name: 'Reading', type: 'custom' });
      const res = await request(app).delete(`/api/habit-definitions/${habit.id}`);
      expect(res.status).toBe(204);

      const list = await request(app).get(`/api/habit-definitions?userId=${user.id}`);
      expect(list.body).toEqual([]);
    });

    it('returns 404 for an unknown id', async () => {
      const res = await request(app).delete('/api/habit-definitions/9999');
      expect(res.status).toBe(404);
    });

    describe('delete completely (habit with Entries)', () => {
      async function logEntry(userId: number, habitId: number, date: string) {
        const res = await request(app)
          .post('/api/entries')
          .send({ userId, habitDefinitionId: habitId, date, data: { number: 1 } });
        expect(res.status).toBe(201);
        return res.body as { id: number };
      }

      it('deletes the habit and all of its Entries without a 409', async () => {
        const user = await createUser('Alice');
        const reading = await createHabit(user.id, { name: 'Reading', type: 'custom' });
        const other = await createHabit(user.id, { name: 'Cooking', type: 'custom' });
        const a = await logEntry(user.id, reading.id, '2026-11-17');
        await logEntry(user.id, reading.id, '2026-11-18');
        const keep = await logEntry(user.id, other.id, '2026-11-18');

        const res = await request(app).delete(`/api/habit-definitions/${reading.id}`);

        expect(res.status).toBe(204);
        const list = await request(app).get(`/api/habit-definitions?userId=${user.id}`);
        expect((list.body as HabitDefinition[]).map((h) => h.name)).toEqual(['Cooking']);
        const entries = await request(app).get(`/api/entries?userId=${user.id}`);
        expect(entries.body.items.map((e: { id: number }) => e.id)).toEqual([keep.id]);
        expect((await request(app).put(`/api/entries/${a.id}`).send({ date: '2026-11-19' })).status).toBe(404);
      });

      it('is all-or-nothing: a failure partway leaves the habit and its Entries untouched', async () => {
        const user = await createUser('Alice');
        const reading = await createHabit(user.id, { name: 'Reading', type: 'custom' });
        await logEntry(user.id, reading.id, '2026-11-17');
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

        expect(() => failing.delete(reading.id)).toThrow('boom');

        const list = (await request(app).get(`/api/habit-definitions?userId=${user.id}`))
          .body as HabitDefinition[];
        expect(list).toMatchObject([{ id: reading.id, entryCount: 1 }]);
      });

      it('deletes a Routine left with one habit and abandons its Reward in the same change', async () => {
        const user = await createUser('Alice');
        const a = await createHabit(user.id, { name: 'Stretch', type: 'custom' });
        const b = await createHabit(user.id, { name: 'Meditate', type: 'custom' });
        await logEntry(user.id, a.id, '2026-11-17');
        const routine = await request(app)
          .post('/api/routines')
          .send({ userId: user.id, name: 'Morning', habitDefinitionIds: [a.id, b.id], today: '2026-11-16' });
        expect(routine.status).toBe(201);
        await request(app)
          .post('/api/rewards')
          .send({
            userId: user.id,
            routineId: routine.body.id,
            name: 'Treat',
            price: 50,
            tariff: 3,
            startDate: '2026-11-16',
          });

        const res = await request(app).delete(`/api/habit-definitions/${a.id}`);

        expect(res.status).toBe(204);
        const routines = await request(app).get('/api/routines').query({ userId: user.id });
        expect(routines.body).toEqual([]);
        const history = await request(app).get('/api/rewards/history').query({ userId: user.id });
        expect(history.body).toMatchObject([{ status: 'abandoned', routineName: 'Morning' }]);
      });

      it('bumps the data-version token of the User', async () => {
        const user = await createUser('Alice');
        const reading = await createHabit(user.id, { name: 'Reading', type: 'custom' });
        await logEntry(user.id, reading.id, '2026-11-17');
        const before = await request(app).get('/api/sync/version').query({ userId: user.id });

        await request(app).delete(`/api/habit-definitions/${reading.id}`);

        const after = await request(app).get('/api/sync/version').query({ userId: user.id });
        expect(after.body).not.toEqual(before.body);
      });
    });
  });

  describe('POST /habit-definitions/:id/archive', () => {
    async function logEntry(userId: number, habitId: number, date: string, recordedOn?: string) {
      return request(app)
        .post('/api/entries')
        .send({ userId, habitDefinitionId: habitId, date, recordedOn, data: { number: 1 } });
    }
    const archive = (id: number) => request(app).post(`/api/habit-definitions/${id}/archive`);

    it('archives a habit with Entries, keeps its Entries and flags it archived in the list', async () => {
      const user = await createUser('Alice');
      const reading = await createHabit(user.id, { name: 'Reading', type: 'custom' });
      await logEntry(user.id, reading.id, '2026-11-17');

      const res = await archive(reading.id);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: reading.id, archived: true, entryCount: 1 });
      const list = (await request(app).get(`/api/habit-definitions?userId=${user.id}`))
        .body as HabitDefinition[];
      expect(list).toMatchObject([{ id: reading.id, archived: true, entryCount: 1 }]);
    });

    it('new habits are not archived', async () => {
      const user = await createUser('Alice');
      const reading = await createHabit(user.id, { name: 'Reading', type: 'custom' });
      expect(reading.archived).toBe(false);
    });

    it('refuses a habit without Entries with 409', async () => {
      const user = await createUser('Alice');
      const reading = await createHabit(user.id, { name: 'Reading', type: 'custom' });
      expect((await archive(reading.id)).status).toBe(409);
    });

    it('refuses an already archived habit with 409 (one-way)', async () => {
      const user = await createUser('Alice');
      const reading = await createHabit(user.id, { name: 'Reading', type: 'custom' });
      await logEntry(user.id, reading.id, '2026-11-17');
      await archive(reading.id);
      expect((await archive(reading.id)).status).toBe(409);
    });

    it('returns 404 for an unknown habit', async () => {
      expect((await archive(9999)).status).toBe(404);
    });

    it('bumps the data-version token of the User', async () => {
      const user = await createUser('Alice');
      const reading = await createHabit(user.id, { name: 'Reading', type: 'custom' });
      await logEntry(user.id, reading.id, '2026-11-17');
      const version = async () =>
        (await request(app).get('/api/sync/version').query({ userId: user.id })).body.version;
      const before = await version();

      await archive(reading.id);

      expect(await version()).not.toBe(before);
    });

    it('abandons the active Reward keeping its Pot and the habit name', async () => {
      const user = await createUser('Alice');
      const reading = await createHabit(user.id, { name: 'Reading', type: 'custom' });
      const reward = await request(app)
        .post('/api/rewards')
        .send({
          userId: user.id,
          habitDefinitionId: reading.id,
          name: 'Book',
          price: 50,
          tariff: 3,
          startDate: '2026-11-16',
        });
      for (const d of ['16', '17', '18', '19']) {
        await logEntry(user.id, reading.id, `2026-11-${d}`, `2026-11-${d}`);
      }

      await archive(reading.id);

      const history = await request(app).get('/api/rewards/history').query({ userId: user.id });
      expect(history.body).toMatchObject([
        { id: reward.body.id, status: 'abandoned', habitName: 'Reading', pot: 12 },
      ]);
      const active = await request(app).get('/api/rewards').query({ userId: user.id, today: '2026-11-25' });
      expect(active.body).toEqual([]);
    });

    it('takes the habit out of its Routines and deletes a Routine left with one habit', async () => {
      const user = await createUser('Alice');
      const a = await createHabit(user.id, { name: 'Stretch', type: 'custom' });
      const b = await createHabit(user.id, { name: 'Meditate', type: 'custom' });
      const c = await createHabit(user.id, { name: 'Journal', type: 'custom' });
      await logEntry(user.id, a.id, '2026-11-17');
      await logEntry(user.id, b.id, '2026-11-17');
      const mk = (name: string, ids: number[]) =>
        request(app)
          .post('/api/routines')
          .send({ userId: user.id, name, habitDefinitionIds: ids, today: '2026-11-16' });
      await mk('Pair', [a.id, b.id]);
      await mk('Trio', [a.id, b.id, c.id]);

      await archive(a.id);

      const routines = await request(app).get('/api/routines').query({ userId: user.id });
      expect(routines.body).toMatchObject([{ name: 'Trio', habitDefinitionIds: [b.id, c.id] }]);
    });

    it('is all-or-nothing: a failure partway leaves the habit unarchived', async () => {
      const user = await createUser('Alice');
      const reading = await createHabit(user.id, { name: 'Reading', type: 'custom' });
      await logEntry(user.id, reading.id, '2026-11-17');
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

      expect(() => failing.archive(reading.id)).toThrow('boom');

      const list = (await request(app).get(`/api/habit-definitions?userId=${user.id}`))
        .body as HabitDefinition[];
      expect(list).toMatchObject([{ id: reading.id, archived: false }]);
    });

    it('refuses to edit an Archived Habit (rename, recolor, retype, toggle)', async () => {
      const user = await createUser('Alice');
      const reading = await createHabit(user.id, { name: 'Reading', type: 'custom' });
      await logEntry(user.id, reading.id, '2026-11-17');
      await archive(reading.id);

      for (const body of [{ name: 'Books' }, { color: '#3b82f6' }, { type: 'writing' }, { positive: false }]) {
        const res = await request(app).put(`/api/habit-definitions/${reading.id}`).send(body);
        expect(res.status).toBe(409);
      }
    });

    it('refuses new Entries, edits and deletions for an Archived Habit', async () => {
      const user = await createUser('Alice');
      const reading = await createHabit(user.id, { name: 'Reading', type: 'custom' });
      const first = (await logEntry(user.id, reading.id, '2026-11-17')).body as { id: number };
      await archive(reading.id);

      expect((await logEntry(user.id, reading.id, '2026-11-18')).status).toBe(409);
      expect(
        (await request(app).put(`/api/entries/${first.id}`).send({ date: '2026-11-19' })).status,
      ).toBe(409);
      expect((await request(app).delete(`/api/entries/${first.id}`)).status).toBe(409);
      const list = (await request(app).get(`/api/habit-definitions?userId=${user.id}`))
        .body as HabitDefinition[];
      expect(list[0].entryCount).toBe(1);
    });

    it('refuses a new Reward or a Routine membership for an Archived Habit', async () => {
      const user = await createUser('Alice');
      const a = await createHabit(user.id, { name: 'Stretch', type: 'custom' });
      const b = await createHabit(user.id, { name: 'Meditate', type: 'custom' });
      await logEntry(user.id, a.id, '2026-11-17');
      await archive(a.id);

      const reward = await request(app)
        .post('/api/rewards')
        .send({ userId: user.id, habitDefinitionId: a.id, name: 'X', price: 10, tariff: 1, startDate: '2026-11-16' });
      const routine = await request(app)
        .post('/api/routines')
        .send({ userId: user.id, name: 'Pair', habitDefinitionIds: [a.id, b.id], today: '2026-11-16' });

      expect(reward.status).toBe(409);
      expect(routine.status).toBe(409);
    });

    it('keeps Entries of an Archived Habit out of the Entries list', async () => {
      const user = await createUser('Alice');
      const reading = await createHabit(user.id, { name: 'Reading', type: 'custom' });
      const cooking = await createHabit(user.id, { name: 'Cooking', type: 'custom' });
      await logEntry(user.id, reading.id, '2026-11-17');
      const kept = (await logEntry(user.id, cooking.id, '2026-11-17')).body as { id: number };
      await archive(reading.id);

      const list = await request(app).get('/api/entries').query({ userId: user.id });

      expect(list.body.items.map((e: { id: number }) => e.id)).toEqual([kept.id]);
    });

    it('can still be deleted completely, with its Entries', async () => {
      const user = await createUser('Alice');
      const reading = await createHabit(user.id, { name: 'Reading', type: 'custom' });
      await logEntry(user.id, reading.id, '2026-11-17');
      await archive(reading.id);

      expect((await request(app).delete(`/api/habit-definitions/${reading.id}`)).status).toBe(204);
      const entries = await request(app).get(`/api/entries?userId=${user.id}`);
      expect(entries.body.items).toEqual([]);
    });
  });

  describe('entryCount', () => {
    it('reports how many Entries each habit has, and keeps hasEntries in step', async () => {
      const user = await createUser('Alice');
      const reading = await createHabit(user.id, { name: 'Reading', type: 'custom' });
      const empty = await createHabit(user.id, { name: 'Cooking', type: 'custom' });
      for (const date of ['2026-11-17', '2026-11-18', '2026-11-19']) {
        await request(app)
          .post('/api/entries')
          .send({ userId: user.id, habitDefinitionId: reading.id, date, data: { number: 1 } });
      }

      const list = (await request(app).get(`/api/habit-definitions?userId=${user.id}`))
        .body as HabitDefinition[];

      expect(list.find((h) => h.id === reading.id)).toMatchObject({ entryCount: 3, hasEntries: true });
      expect(list.find((h) => h.id === empty.id)).toMatchObject({ entryCount: 0, hasEntries: false });
    });
  });

  describe('color selection', () => {
    it('persists an explicit curated color on create (positive habit)', async () => {
      const user = await createUser('Alice');
      const targetColor = CURATED_COLORS[1];
      const res = await request(app)
        .post('/api/habit-definitions')
        .send({ userId: user.id, name: 'Reading', type: 'custom', color: targetColor });
      expect(res.status).toBe(201);
      expect(res.body.color).toBe(targetColor);
    });

    it('rejects an out-of-set color on create', async () => {
      const user = await createUser('Alice');
      const res = await request(app)
        .post('/api/habit-definitions')
        .send({ userId: user.id, name: 'Reading', type: 'custom', color: '#000000' });
      expect(res.status).toBe(400);
    });

    it('rejects NEGATIVE_COLOR for a positive habit on create', async () => {
      const user = await createUser('Alice');
      const res = await request(app)
        .post('/api/habit-definitions')
        .send({ userId: user.id, name: 'Reading', type: 'custom', positive: true, color: NEGATIVE_COLOR });
      expect(res.status).toBe(400);
    });

    it('accepts NEGATIVE_COLOR for a negative habit on create', async () => {
      const user = await createUser('Alice');
      const res = await request(app)
        .post('/api/habit-definitions')
        .send({ userId: user.id, name: 'Junk food', type: 'custom', positive: false, color: NEGATIVE_COLOR });
      expect(res.status).toBe(201);
      expect(res.body.color).toBe(NEGATIVE_COLOR);
    });

    it('accepts a curated (non-red) color for a negative habit on create', async () => {
      const user = await createUser('Alice');
      const res = await request(app)
        .post('/api/habit-definitions')
        .send({ userId: user.id, name: 'Junk food', type: 'custom', positive: false, color: CURATED_COLORS[0] });
      expect(res.status).toBe(201);
      expect(res.body.color).toBe(CURATED_COLORS[0]);
    });

    it('updates the color via PUT', async () => {
      const user = await createUser('Alice');
      const habit = await createHabit(user.id, { name: 'Reading', type: 'custom' });
      const newColor = CURATED_COLORS.find((c) => c !== habit.color)!;
      const res = await request(app)
        .put(`/api/habit-definitions/${habit.id}`)
        .send({ color: newColor });
      expect(res.status).toBe(200);
      expect(res.body.color).toBe(newColor);
    });

    it('rejects an out-of-set color on PUT', async () => {
      const user = await createUser('Alice');
      const habit = await createHabit(user.id, { name: 'Reading', type: 'custom' });
      const res = await request(app)
        .put(`/api/habit-definitions/${habit.id}`)
        .send({ color: '#000000' });
      expect(res.status).toBe(400);
    });

    it('rejects NEGATIVE_COLOR for a positive habit on PUT', async () => {
      const user = await createUser('Alice');
      const habit = await createHabit(user.id, { name: 'Reading', type: 'custom', positive: true });
      const res = await request(app)
        .put(`/api/habit-definitions/${habit.id}`)
        .send({ color: NEGATIVE_COLOR });
      expect(res.status).toBe(400);
    });

    it('keeps existing color when no color is provided on PUT', async () => {
      const user = await createUser('Alice');
      const habit = await createHabit(user.id, { name: 'Reading', type: 'custom' });
      const res = await request(app)
        .put(`/api/habit-definitions/${habit.id}`)
        .send({ name: 'Books' });
      expect(res.status).toBe(200);
      expect(res.body.color).toBe(habit.color);
    });
  });

  describe('seed', () => {
    it('seeds the eight example habits for a user', async () => {
      const user = await createUser('Alice');
      seedHabitDefinitionsForUser(user.id);
      const res = await request(app).get(`/api/habit-definitions?userId=${user.id}`);

      const names = res.body.map((h: HabitDefinition) => h.name);
      expect(names).toEqual([
        'Running',
        'Rowing',
        'Writing',
        'Reading',
        'Meat consuming',
        'Fast food consuming',
        'Cooking',
        'Social interactions',
      ]);

      const meat = res.body.find((h: HabitDefinition) => h.name === 'Meat consuming');
      expect(meat.positive).toBe(false);
      expect(meat.color).toBe(NEGATIVE_COLOR);
    });

    it('seeds only the requested user', async () => {
      const alice = await createUser('Alice');
      const bob = await createUser('Bob');
      seedHabitDefinitionsForUser(alice.id);

      const aliceList = (await request(app).get(`/api/habit-definitions?userId=${alice.id}`))
        .body as HabitDefinition[];
      const bobList = (await request(app).get(`/api/habit-definitions?userId=${bob.id}`))
        .body as HabitDefinition[];

      expect(aliceList).toHaveLength(8);
      expect(bobList).toHaveLength(0);
    });
  });
});
