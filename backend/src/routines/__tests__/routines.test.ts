import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import type { HabitDefinition, Routine, User } from '@habitsapp/shared';

const app = createApp();

async function createUser(name: string): Promise<User> {
  const res = await request(app).post('/api/users').send({ name });
  return res.body as User;
}

async function createHabit(
  userId: number,
  name: string,
  extra: { type?: string; positive?: boolean } = {},
): Promise<HabitDefinition> {
  const res = await request(app)
    .post('/api/habit-definitions')
    .send({ userId, name, type: 'custom', ...extra });
  return res.body as HabitDefinition;
}

async function createRoutine(userId: number, name: string, habitDefinitionIds: number[]) {
  return request(app).post('/api/routines').send({ userId, name, habitDefinitionIds });
}

async function listRoutines(userId: number): Promise<Routine[]> {
  const res = await request(app).get('/api/routines').query({ userId });
  return res.body as Routine[];
}

async function setup() {
  const user = await createUser('Alice');
  const meditate = await createHabit(user.id, 'Meditate');
  const stretch = await createHabit(user.id, 'Stretch');
  const journal = await createHabit(user.id, 'Journal');
  return { user, meditate, stretch, journal };
}

describe('Routines API', () => {
  describe('GET /routines', () => {
    it('rejects without userId', async () => {
      const res = await request(app).get('/api/routines');
      expect(res.status).toBe(400);
    });

    it('is empty for a User with no Routines', async () => {
      const { user } = await setup();
      expect(await listRoutines(user.id)).toEqual([]);
    });
  });

  describe('POST /routines', () => {
    it('creates a Routine with its habits and lists it', async () => {
      const { user, meditate, stretch, journal } = await setup();

      const res = await createRoutine(user.id, 'Morning', [meditate.id, stretch.id, journal.id]);

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        userId: user.id,
        name: 'Morning',
        habitDefinitionIds: [meditate.id, stretch.id, journal.id],
      });
      const list = await listRoutines(user.id);
      expect(list).toHaveLength(1);
      expect(list[0].habitDefinitionIds).toEqual([meditate.id, stretch.id, journal.id]);
    });

    it('does not show a Routine to another User', async () => {
      const { user, meditate, stretch } = await setup();
      const bob = await createUser('Bob');
      await createRoutine(user.id, 'Morning', [meditate.id, stretch.id]);

      expect(await listRoutines(bob.id)).toEqual([]);
    });

    it('rejects a Negative Habit and saves nothing', async () => {
      const { user, meditate } = await setup();
      const fastFood = await createHabit(user.id, 'Fast food', { positive: false });

      const res = await createRoutine(user.id, 'Morning', [meditate.id, fastFood.id]);

      expect(res.status).toBe(400);
      expect(await listRoutines(user.id)).toEqual([]);
    });

    it("rejects another User's habit with 403", async () => {
      const { user, meditate } = await setup();
      const bob = await createUser('Bob');
      const bobsHabit = await createHabit(bob.id, 'Read');

      const res = await createRoutine(user.id, 'Morning', [meditate.id, bobsHabit.id]);

      expect(res.status).toBe(403);
      expect(await listRoutines(user.id)).toEqual([]);
    });

    it('rejects a missing habit with 404', async () => {
      const { user, meditate } = await setup();

      const res = await createRoutine(user.id, 'Morning', [meditate.id, 99999]);

      expect(res.status).toBe(404);
    });

    it('requires at least two distinct habits (OQ-001)', async () => {
      const { user, meditate } = await setup();

      expect((await createRoutine(user.id, 'Solo', [meditate.id])).status).toBe(400);
      expect((await createRoutine(user.id, 'Twice', [meditate.id, meditate.id])).status).toBe(400);
      expect((await createRoutine(user.id, 'Empty', [])).status).toBe(400);
    });

    it('requires a name within the habit-name length limit', async () => {
      const { user, meditate, stretch } = await setup();

      expect((await createRoutine(user.id, '   ', [meditate.id, stretch.id])).status).toBe(400);
      expect((await createRoutine(user.id, 'x'.repeat(101), [meditate.id, stretch.id])).status).toBe(
        400,
      );
    });

    it('lets a habit belong to more than one Routine', async () => {
      const { user, meditate, stretch } = await setup();
      const read = await createHabit(user.id, 'Read');
      await createRoutine(user.id, 'Morning', [meditate.id, stretch.id]);

      const res = await createRoutine(user.id, 'Evening', [stretch.id, read.id]);

      expect(res.status).toBe(201);
      const list = await listRoutines(user.id);
      expect(list.filter((r) => r.habitDefinitionIds.includes(stretch.id))).toHaveLength(2);
    });

    it('bumps the user data-version token', async () => {
      const { user, meditate, stretch } = await setup();
      const before = (await request(app).get('/api/sync/version').query({ userId: user.id })).body
        .version;

      await createRoutine(user.id, 'Morning', [meditate.id, stretch.id]);

      const after = (await request(app).get('/api/sync/version').query({ userId: user.id })).body
        .version;
      expect(after).not.toBe(before);
    });
  });

  describe('PUT /routines/:id', () => {
    it('renames a Routine and changes its habits', async () => {
      const { user, meditate, stretch, journal } = await setup();
      const created = await createRoutine(user.id, 'Morning', [
        meditate.id,
        stretch.id,
        journal.id,
      ]);

      const res = await request(app)
        .put(`/api/routines/${created.body.id}`)
        .send({ userId: user.id, name: 'Early', habitDefinitionIds: [meditate.id, stretch.id] });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        name: 'Early',
        habitDefinitionIds: [meditate.id, stretch.id],
      });
      const list = await listRoutines(user.id);
      expect(list).toHaveLength(1);
      expect(list[0].name).toBe('Early');
    });

    it("rejects another User's habit and changes nothing", async () => {
      const { user, meditate, stretch } = await setup();
      const bob = await createUser('Bob');
      const bobsHabit = await createHabit(bob.id, 'Read');
      const created = await createRoutine(user.id, 'Morning', [meditate.id, stretch.id]);

      const res = await request(app)
        .put(`/api/routines/${created.body.id}`)
        .send({ userId: user.id, habitDefinitionIds: [meditate.id, bobsHabit.id] });

      expect(res.status).toBe(403);
      expect((await listRoutines(user.id))[0].habitDefinitionIds).toEqual([meditate.id, stretch.id]);
    });

    it('rejects a Negative Habit and a set below two habits', async () => {
      const { user, meditate, stretch } = await setup();
      const fastFood = await createHabit(user.id, 'Fast food', { positive: false });
      const created = await createRoutine(user.id, 'Morning', [meditate.id, stretch.id]);
      const url = `/api/routines/${created.body.id}`;

      expect(
        (
          await request(app)
            .put(url)
            .send({ userId: user.id, habitDefinitionIds: [meditate.id, fastFood.id] })
        ).status,
      ).toBe(400);
      expect(
        (await request(app).put(url).send({ userId: user.id, habitDefinitionIds: [meditate.id] }))
          .status,
      ).toBe(400);
    });

    it('is owner only (403) and 404 when missing', async () => {
      const { user, meditate, stretch } = await setup();
      const bob = await createUser('Bob');
      const created = await createRoutine(user.id, 'Morning', [meditate.id, stretch.id]);

      const foreign = await request(app)
        .put(`/api/routines/${created.body.id}`)
        .send({ userId: bob.id, name: 'Mine now' });
      const missing = await request(app).put('/api/routines/99999').send({ userId: user.id, name: 'X' });

      expect(foreign.status).toBe(403);
      expect(missing.status).toBe(404);
    });
  });

  describe('DELETE /routines/:id', () => {
    it('deletes a Routine and leaves its habits and Entries alone', async () => {
      const { user, meditate, stretch } = await setup();
      const created = await createRoutine(user.id, 'Morning', [meditate.id, stretch.id]);
      await request(app)
        .post('/api/entries')
        .send({ userId: user.id, habitDefinitionId: meditate.id, date: '2026-11-26', data: {} });

      const res = await request(app)
        .delete(`/api/routines/${created.body.id}`)
        .query({ userId: user.id });

      expect(res.status).toBe(204);
      expect(await listRoutines(user.id)).toEqual([]);
      const habits = (await request(app).get('/api/habit-definitions').query({ userId: user.id }))
        .body as HabitDefinition[];
      expect(habits.map((h) => h.id)).toEqual(
        expect.arrayContaining([meditate.id, stretch.id]),
      );
      const page = await request(app).get('/api/entries').query({ userId: user.id });
      expect(page.body.items).toHaveLength(1);
    });

    it('is owner only (403) and 404 when missing', async () => {
      const { user, meditate, stretch } = await setup();
      const bob = await createUser('Bob');
      const created = await createRoutine(user.id, 'Morning', [meditate.id, stretch.id]);

      const foreign = await request(app)
        .delete(`/api/routines/${created.body.id}`)
        .query({ userId: bob.id });
      const missing = await request(app).delete('/api/routines/99999').query({ userId: user.id });

      expect(foreign.status).toBe(403);
      expect(missing.status).toBe(404);
      expect(await listRoutines(user.id)).toHaveLength(1);
    });
  });

  describe('automatic removal of a habit (BR-006)', () => {
    it('removes a deleted habit from its Routines', async () => {
      const { user, meditate, stretch, journal } = await setup();
      await createRoutine(user.id, 'Morning', [meditate.id, stretch.id, journal.id]);

      const res = await request(app).delete(`/api/habit-definitions/${journal.id}`);

      expect(res.status).toBe(204);
      expect((await listRoutines(user.id))[0].habitDefinitionIds).toEqual([meditate.id, stretch.id]);
    });

    it('removes a Custom habit switched to negative from every Routine', async () => {
      const { user, meditate, stretch, journal } = await setup();
      const cooking = await createHabit(user.id, 'Cooking');
      await createRoutine(user.id, 'Morning', [meditate.id, stretch.id, cooking.id]);
      await createRoutine(user.id, 'Evening', [journal.id, cooking.id, stretch.id]);

      const res = await request(app)
        .put(`/api/habit-definitions/${cooking.id}`)
        .send({ positive: false });

      expect(res.status).toBe(200);
      const list = await listRoutines(user.id);
      expect(list.flatMap((r) => r.habitDefinitionIds)).not.toContain(cooking.id);
      expect(list).toHaveLength(2);
    });

    it('deletes a Routine left with fewer than two habits (OQ-001)', async () => {
      const { user, meditate, stretch } = await setup();
      await createRoutine(user.id, 'Morning', [meditate.id, stretch.id]);

      await request(app).delete(`/api/habit-definitions/${stretch.id}`);

      expect(await listRoutines(user.id)).toEqual([]);
    });
  });
});
