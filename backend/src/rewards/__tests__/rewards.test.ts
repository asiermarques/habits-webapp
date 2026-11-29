import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import type { HabitDefinition, Reward, User } from '@habitsapp/shared';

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

function rewardBody(userId: number, habitDefinitionId: number, overrides = {}) {
  return {
    userId,
    habitDefinitionId,
    name: 'New trainers',
    price: 120,
    tariff: 3,
    startDate: '2026-11-26',
    ...overrides,
  };
}

describe('Rewards API', () => {
  describe('POST /rewards', () => {
    it('creates an active Reward on a positive Habit Definition', async () => {
      const user = await createUser('Alice');
      const running = await createHabit(user.id, { name: 'Running', type: 'workout' });

      const res = await request(app).post('/api/rewards').send(rewardBody(user.id, running.id));

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        userId: user.id,
        habitDefinitionId: running.id,
        name: 'New trainers',
        price: 120,
        tariff: 3,
        status: 'active',
        startDate: '2026-11-26',
      });
      expect(typeof res.body.id).toBe('number');
    });

    it('rejects a Reward on a Negative Habit and creates nothing', async () => {
      const user = await createUser('Alice');
      const fastFood = await createHabit(user.id, {
        name: 'Fast food',
        type: 'custom',
        positive: false,
      });

      const res = await request(app).post('/api/rewards').send(rewardBody(user.id, fastFood.id));

      expect(res.status).toBe(400);
      const list = await request(app).get(`/api/rewards?userId=${user.id}`);
      expect(list.body).toEqual([]);
    });

    it('rejects a second active Reward on the same habit with a conflict', async () => {
      const user = await createUser('Alice');
      const running = await createHabit(user.id, { name: 'Running', type: 'workout' });
      await request(app).post('/api/rewards').send(rewardBody(user.id, running.id));

      const res = await request(app)
        .post('/api/rewards')
        .send(rewardBody(user.id, running.id, { name: 'Another' }));

      expect(res.status).toBe(409);
    });

    it('allows a Reward on each of several habits', async () => {
      const user = await createUser('Alice');
      const running = await createHabit(user.id, { name: 'Running', type: 'workout' });
      const reading = await createHabit(user.id, { name: 'Reading', type: 'custom' });
      await request(app).post('/api/rewards').send(rewardBody(user.id, running.id));

      const res = await request(app)
        .post('/api/rewards')
        .send(rewardBody(user.id, reading.id, { name: 'New book' }));

      expect(res.status).toBe(201);
      const list = (await request(app).get(`/api/rewards?userId=${user.id}`)).body as Reward[];
      expect(list.map((r) => (r as { name?: string }).name).sort()).toEqual(['New book', 'New trainers']);
    });

    it('rejects another User’s Habit Definition with 403', async () => {
      const alice = await createUser('Alice');
      const bob = await createUser('Bob');
      const bobsHabit = await createHabit(bob.id, { name: 'Running', type: 'workout' });

      const res = await request(app).post('/api/rewards').send(rewardBody(alice.id, bobsHabit.id));

      expect(res.status).toBe(403);
    });

    it('returns 404 for a Habit Definition that does not exist', async () => {
      const user = await createUser('Alice');
      const res = await request(app).post('/api/rewards').send(rewardBody(user.id, 9999));
      expect(res.status).toBe(404);
    });

    it.each([
      ['a zero price', { price: 0 }],
      ['a negative price', { price: -5 }],
      ['a zero tariff', { tariff: 0 }],
      ['an empty name', { name: '   ' }],
      ['a malformed start date', { startDate: '26/11/2026' }],
    ])('rejects %s', async (_label, overrides) => {
      const user = await createUser('Alice');
      const running = await createHabit(user.id, { name: 'Running', type: 'workout' });

      const res = await request(app)
        .post('/api/rewards')
        .send(rewardBody(user.id, running.id, overrides));

      expect(res.status).toBe(400);
    });

    it('bumps the user data-version token', async () => {
      const user = await createUser('Alice');
      const running = await createHabit(user.id, { name: 'Running', type: 'workout' });
      const before = (await request(app).get(`/api/sync/version?userId=${user.id}`)).body.version;

      await request(app).post('/api/rewards').send(rewardBody(user.id, running.id));

      const after = (await request(app).get(`/api/sync/version?userId=${user.id}`)).body.version;
      expect(after).not.toBe(before);
    });
  });

  describe('GET /rewards', () => {
    it('rejects without userId', async () => {
      const res = await request(app).get('/api/rewards');
      expect(res.status).toBe(400);
    });

    it('lists only the requested User’s active Rewards', async () => {
      const alice = await createUser('Alice');
      const bob = await createUser('Bob');
      const aliceRunning = await createHabit(alice.id, { name: 'Running', type: 'workout' });
      const bobRunning = await createHabit(bob.id, { name: 'Running', type: 'workout' });
      await request(app).post('/api/rewards').send(rewardBody(alice.id, aliceRunning.id));
      await request(app)
        .post('/api/rewards')
        .send(rewardBody(bob.id, bobRunning.id, { name: 'Bob’s reward' }));

      const list = (await request(app).get(`/api/rewards?userId=${alice.id}`)).body as Reward[];

      expect(list.map((r) => (r as { name?: string }).name)).toEqual(['New trainers']);
    });
  });

  describe('GET /rewards Pot', () => {
    // 2026-11-16 is a Monday; the week 16–22 settles on Monday 2026-11-23.
    async function setup(startDate = '2026-11-16') {
      const user = await createUser('Alice');
      const running = await createHabit(user.id, { name: 'Running', type: 'workout' });
      await request(app)
        .post('/api/rewards')
        .send(rewardBody(user.id, running.id, { startDate }));
      return { user, running };
    }

    async function logEntry(
      userId: number,
      habitDefinitionId: number,
      date: string,
      recordedOn?: string,
    ) {
      return request(app)
        .post('/api/entries')
        .send({ userId, habitDefinitionId, date, data: { duration: 30 }, recordedOn });
    }

    async function pots(userId: number, today: string) {
      const res = await request(app).get(`/api/rewards?userId=${userId}&today=${today}`);
      return (res.body as (Reward & { pot: number })[]).map((r) => r.pot);
    }

    it('starts at 0', async () => {
      const { user } = await setup();
      expect(await pots(user.id, '2026-11-16')).toEqual([0]);
    });

    it('grows by tariff × complete days once an Earning Week has settled on Monday', async () => {
      const { user, running } = await setup();
      for (const d of ['16', '17', '18', '19', '20']) {
        await logEntry(user.id, running.id, `2026-11-${d}`, `2026-11-${d}`);
      }

      expect(await pots(user.id, '2026-11-23')).toEqual([15]);
    });

    it('does not include the week on its last Sunday', async () => {
      const { user, running } = await setup();
      for (const d of ['19', '20', '21', '22']) {
        await logEntry(user.id, running.id, `2026-11-${d}`, `2026-11-${d}`);
      }

      expect(await pots(user.id, '2026-11-22')).toEqual([0]);
      expect(await pots(user.id, '2026-11-23')).toEqual([12]);
    });

    it('does not change for a week below the minimum', async () => {
      const { user, running } = await setup();
      for (const d of ['16', '17', '18']) {
        await logEntry(user.id, running.id, `2026-11-${d}`, `2026-11-${d}`);
      }

      expect(await pots(user.id, '2026-11-23')).toEqual([0]);
    });

    it('applies the partial first-week minimum for a Reward started on a Thursday', async () => {
      const { user, running } = await setup('2026-11-19');
      await logEntry(user.id, running.id, '2026-11-20', '2026-11-20');
      await logEntry(user.id, running.id, '2026-11-22', '2026-11-22');

      expect(await pots(user.id, '2026-11-23')).toEqual([6]);
    });

    it('earns nothing for an Entry recorded outside the Accrual Window, which still lists', async () => {
      const { user, running } = await setup();
      // Tuesday recorded on Thursday: outside the window, so only 3 Complete Days.
      for (const d of ['16', '18', '19']) {
        await logEntry(user.id, running.id, `2026-11-${d}`, `2026-11-${d}`);
      }
      const late = await logEntry(user.id, running.id, '2026-11-17', '2026-11-19');

      expect(late.status).toBe(201);
      expect(await pots(user.id, '2026-11-23')).toEqual([0]);
      const list = await request(app).get(`/api/entries?userId=${user.id}`);
      expect(list.body.items).toHaveLength(4);
    });

    it('lists the dates of the Entries inside the Accrual Window so a client can recompute the Pot', async () => {
      const { user, running } = await setup();
      await logEntry(user.id, running.id, '2026-11-16', '2026-11-16');
      await logEntry(user.id, running.id, '2026-11-16', '2026-11-17');
      await logEntry(user.id, running.id, '2026-11-18', '2026-11-18');
      // Recorded three days late: outside the window, so not an earning date.
      await logEntry(user.id, running.id, '2026-11-17', '2026-11-20');

      const res = await request(app).get(`/api/rewards?userId=${user.id}&today=2026-11-23`);

      expect(res.body[0].earningDates.sort()).toEqual(['2026-11-16', '2026-11-16', '2026-11-18']);
    });

    it('lists the superseded Tariffs so a client can recompute the Pot', async () => {
      const { user } = await setup();
      const [reward] = (await request(app).get(`/api/rewards?userId=${user.id}&today=2026-11-24`))
        .body as Reward[];
      await request(app)
        .put(`/api/rewards/${reward.id}`)
        .send({ userId: user.id, today: '2026-11-24', tariff: 5 });

      const res = await request(app).get(`/api/rewards?userId=${user.id}&today=2026-11-24`);

      expect(res.body[0]).toMatchObject({
        tariff: 5,
        previousTariffs: [{ until: '2026-11-23', tariff: 3 }],
      });
    });

    it('re-dating an Entry re-records it, while an edit that keeps the date does not', async () => {
      const { user, running } = await setup();
      for (const d of ['16', '17', '18']) {
        await logEntry(user.id, running.id, `2026-11-${d}`, `2026-11-${d}`);
      }
      const fourth = (await logEntry(user.id, running.id, '2026-11-19', '2026-11-19')).body as { id: number };

      // Same date, later "recordedOn": the Entry keeps its original recorded day.
      await request(app)
        .put(`/api/entries/${fourth.id}`)
        .send({ date: '2026-11-19', data: { duration: 45 }, recordedOn: '2026-11-25' });
      expect(await pots(user.id, '2026-11-23')).toEqual([12]);

      // Re-dated to a day long past its window: recorded again, so it no longer earns.
      await request(app)
        .put(`/api/entries/${fourth.id}`)
        .send({ date: '2026-11-20', data: { duration: 45 }, recordedOn: '2026-11-25' });
      expect(await pots(user.id, '2026-11-23')).toEqual([0]);
    });

    it('counts only the Entries of the Reward’s own habit', async () => {
      const { user } = await setup();
      const reading = await createHabit(user.id, { name: 'Reading', type: 'custom' });
      for (const d of ['16', '17', '18', '19']) {
        await logEntry(user.id, reading.id, `2026-11-${d}`, `2026-11-${d}`);
      }

      expect(await pots(user.id, '2026-11-23')).toEqual([0]);
    });
  });

  describe('achievement', () => {
    // 2026-11-16 is a Monday; the week 16–22 settles on Monday 2026-11-23.
    async function setup(price: number, tariff = 3) {
      const user = await createUser('Alice');
      const running = await createHabit(user.id, { name: 'Running', type: 'workout' });
      const created = await request(app)
        .post('/api/rewards')
        .send(rewardBody(user.id, running.id, { price, tariff, startDate: '2026-11-16' }));
      return { user, running, reward: created.body as Reward };
    }

    async function logWeek(userId: number, habitId: number, days: number) {
      const ids: number[] = [];
      for (let i = 0; i < days; i++) {
        const date = `2026-11-${16 + i}`;
        const res = await request(app)
          .post('/api/entries')
          .send({ userId, habitDefinitionId: habitId, date, recordedOn: date, data: { duration: 30 } });
        ids.push(res.body.id);
      }
      return ids;
    }

    const settle = (userId: number, today: string) =>
      request(app).post('/api/rewards/settle').send({ userId, today });
    const active = async (userId: number, today: string) =>
      (await request(app).get(`/api/rewards?userId=${userId}&today=${today}`)).body as (Reward & {
        pot: number;
      })[];
    const history = async (userId: number) =>
      (await request(app).get(`/api/rewards/history?userId=${userId}`)).body as (Reward & {
        pot: number;
      })[];

    it('caps the Pot at the price', async () => {
      const { user, running } = await setup(10);
      await logWeek(user.id, running.id, 5); // derived 15

      const [reward] = await active(user.id, '2026-11-23');

      expect(reward.pot).toBe(10);
    });

    it('moves a Reward to achieved when a settlement reaches the price', async () => {
      const { user, running, reward } = await setup(12);
      await logWeek(user.id, running.id, 5); // derived 15 ≥ 12

      const res = await settle(user.id, '2026-11-23');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ achieved: [reward.id] });
      expect(await active(user.id, '2026-11-23')).toEqual([]);
      expect(await history(user.id)).toMatchObject([
        { id: reward.id, name: 'New trainers', status: 'achieved', pot: 12 },
      ]);
    });

    it('does not achieve a Reward whose Pot is below the price', async () => {
      const { user, running } = await setup(120);
      await logWeek(user.id, running.id, 5);

      const res = await settle(user.id, '2026-11-23');

      expect(res.body).toEqual({ achieved: [] });
      expect(await active(user.id, '2026-11-23')).toHaveLength(1);
      expect(await history(user.id)).toEqual([]);
    });

    it('does not achieve a Reward before its week has settled', async () => {
      const { user, running } = await setup(12);
      await logWeek(user.id, running.id, 5);

      const res = await settle(user.id, '2026-11-22');

      expect(res.body).toEqual({ achieved: [] });
    });

    it('records the transition exactly once', async () => {
      const { user, running, reward } = await setup(12);
      await logWeek(user.id, running.id, 5);

      await settle(user.id, '2026-11-23');
      const again = await settle(user.id, '2026-11-23');

      expect(again.body).toEqual({ achieved: [] });
      expect((await history(user.id)).map((r) => r.id)).toEqual([reward.id]);
    });

    it('lets the habit take a new Reward once the previous one is achieved', async () => {
      const { user, running, reward } = await setup(12);
      await logWeek(user.id, running.id, 5);
      await settle(user.id, '2026-11-23');

      const res = await request(app)
        .post('/api/rewards')
        .send(rewardBody(user.id, running.id, { name: 'Next one', startDate: '2026-11-23' }));

      expect(res.status).toBe(201);
      const [current] = await active(user.id, '2026-11-23');
      expect(current).toMatchObject({ name: 'Next one', pot: 0 });
      expect(current.id).not.toBe(reward.id);
    });

    it('stays achieved when an Entry of a settled week is deleted later', async () => {
      const { user, running, reward } = await setup(12);
      const ids = await logWeek(user.id, running.id, 5);
      await settle(user.id, '2026-11-23');

      await request(app).delete(`/api/entries/${ids[0]}`);

      expect(await active(user.id, '2026-11-23')).toEqual([]);
      expect(await history(user.id)).toMatchObject([
        { id: reward.id, status: 'achieved', pot: 12 },
      ]);
    });

    it('only settles the requested User’s Rewards', async () => {
      const { user: alice, running: aliceRunning } = await setup(12);
      await logWeek(alice.id, aliceRunning.id, 5);
      const bob = await createUser('Bob');

      const res = await settle(bob.id, '2026-11-23');

      expect(res.body).toEqual({ achieved: [] });
      expect(await active(alice.id, '2026-11-23')).toHaveLength(1);
    });

    it('bumps the user data-version token when a Reward is achieved', async () => {
      const { user, running } = await setup(12);
      await logWeek(user.id, running.id, 5);
      const before = (await request(app).get(`/api/sync/version?userId=${user.id}`)).body.version;

      await settle(user.id, '2026-11-23');

      const after = (await request(app).get(`/api/sync/version?userId=${user.id}`)).body.version;
      expect(after).not.toBe(before);
    });

    it('rejects a settle request without userId', async () => {
      const res = await request(app).post('/api/rewards/settle').send({ today: '2026-11-23' });
      expect(res.status).toBe(400);
    });

    it('rejects a history request without userId', async () => {
      const res = await request(app).get('/api/rewards/history');
      expect(res.status).toBe(400);
    });
  });

  describe('edit and abandon', () => {
    // 2026-11-16 is a Monday. Week A = 16–22 settles on 2026-11-23, week B = 23–29 on 2026-11-30.
    async function setup(overrides = {}) {
      const user = await createUser('Alice');
      const running = await createHabit(user.id, { name: 'Running', type: 'workout' });
      const created = await request(app)
        .post('/api/rewards')
        .send(rewardBody(user.id, running.id, { startDate: '2026-11-16', ...overrides }));
      return { user, running, reward: created.body as Reward };
    }

    async function logDays(userId: number, habitId: number, dates: string[]) {
      for (const date of dates) {
        await request(app)
          .post('/api/entries')
          .send({ userId, habitDefinitionId: habitId, date, recordedOn: date, data: { duration: 30 } });
      }
    }

    const weekA = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20'];
    const weekB4 = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26'];

    const edit = (id: number, body: Record<string, unknown>) =>
      request(app).put(`/api/rewards/${id}`).send(body);
    const abandon = (id: number, body: Record<string, unknown>) =>
      request(app).post(`/api/rewards/${id}/abandon`).send(body);
    const active = async (userId: number, today: string) =>
      (await request(app).get(`/api/rewards?userId=${userId}&today=${today}`)).body as (Reward & {
        pot: number;
      })[];
    const history = async (userId: number) =>
      (await request(app).get(`/api/rewards/history?userId=${userId}`)).body as (Reward & {
        pot: number;
      })[];

    it('edits the name, price and Tariff of an active Reward', async () => {
      const { user, reward } = await setup();

      const res = await edit(reward.id, {
        userId: user.id,
        today: '2026-11-18',
        name: 'Better trainers',
        price: 150,
        tariff: 4,
      });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ name: 'Better trainers', price: 150, tariff: 4, status: 'active' });
      expect(await active(user.id, '2026-11-18')).toMatchObject([
        { name: 'Better trainers', price: 150, tariff: 4 },
      ]);
    });

    it('applies a Tariff change only to weeks that have not settled yet', async () => {
      const { user, running, reward } = await setup(); // Tariff 3
      await logDays(user.id, running.id, [...weekA, ...weekB4]);

      // Tuesday of week B: week A has settled at 3, week B has not.
      await edit(reward.id, { userId: user.id, today: '2026-11-24', tariff: 5 });

      expect(await active(user.id, '2026-11-30')).toMatchObject([{ pot: 15 + 20 }]);
    });

    it('keeps the Tariff of settled weeks through several changes in the same week', async () => {
      const { user, running, reward } = await setup();
      await logDays(user.id, running.id, [...weekA, ...weekB4]);

      await edit(reward.id, { userId: user.id, today: '2026-11-24', tariff: 5 });
      await edit(reward.id, { userId: user.id, today: '2026-11-25', tariff: 7 });

      expect(await active(user.id, '2026-11-30')).toMatchObject([{ pot: 15 + 28 }]);
    });

    it('achieves the Reward immediately when the price is lowered to or below the Pot', async () => {
      const { user, running, reward } = await setup({ price: 120 });
      await logDays(user.id, running.id, weekA); // derived 15 once week A has settled

      const res = await edit(reward.id, { userId: user.id, today: '2026-11-23', price: 10 });

      expect(res.body).toMatchObject({ status: 'achieved', price: 10 });
      expect(await active(user.id, '2026-11-23')).toEqual([]);
      expect(await history(user.id)).toMatchObject([{ id: reward.id, status: 'achieved', pot: 10 }]);
    });

    it('keeps the Reward active when the new price is still above the Pot', async () => {
      const { user, running, reward } = await setup({ price: 120 });
      await logDays(user.id, running.id, weekA);

      const res = await edit(reward.id, { userId: user.id, today: '2026-11-23', price: 16 });

      expect(res.body).toMatchObject({ status: 'active', price: 16 });
    });

    it.each([
      ['a zero price', { price: 0 }],
      ['a negative price', { price: -1 }],
      ['a zero Tariff', { tariff: 0 }],
      ['an empty name', { name: ' ' }],
    ])('rejects %s', async (_label, patch) => {
      const { user, reward } = await setup();

      const res = await edit(reward.id, { userId: user.id, today: '2026-11-18', ...patch });

      expect(res.status).toBe(400);
    });

    it('rejects editing another User’s Reward with 403', async () => {
      const { reward } = await setup();
      const bob = await createUser('Bob');

      const res = await edit(reward.id, { userId: bob.id, today: '2026-11-18', name: 'Mine now' });

      expect(res.status).toBe(403);
    });

    it('returns 404 when the Reward does not exist', async () => {
      const user = await createUser('Alice');
      const res = await edit(9999, { userId: user.id, today: '2026-11-18', name: 'Nope' });
      expect(res.status).toBe(404);
    });

    it('rejects editing a Reward that is no longer active', async () => {
      const { user, reward } = await setup();
      await abandon(reward.id, { userId: user.id, today: '2026-11-18' });

      const res = await edit(reward.id, { userId: user.id, today: '2026-11-18', name: 'Too late' });

      expect(res.status).toBe(409);
    });

    it('abandons a Reward, keeping the Pot it had reached in the history', async () => {
      const { user, running, reward } = await setup();
      await logDays(user.id, running.id, weekA); // 15 once settled

      const res = await abandon(reward.id, { userId: user.id, today: '2026-11-23' });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: reward.id, status: 'abandoned' });
      expect(await active(user.id, '2026-11-23')).toEqual([]);
      expect(await history(user.id)).toMatchObject([
        { id: reward.id, status: 'abandoned', pot: 15 },
      ]);
    });

    it('keeps the abandoned Pot even if Entries are deleted afterwards', async () => {
      const { user, running, reward } = await setup();
      await logDays(user.id, running.id, weekA);
      await abandon(reward.id, { userId: user.id, today: '2026-11-23' });

      const list = await request(app).get(`/api/entries?userId=${user.id}`);
      for (const entry of list.body.items) await request(app).delete(`/api/entries/${entry.id}`);

      expect(await history(user.id)).toMatchObject([{ status: 'abandoned', pot: 15 }]);
    });

    it('lets the habit take a new Reward after abandoning', async () => {
      const { user, running, reward } = await setup();
      await abandon(reward.id, { userId: user.id, today: '2026-11-18' });

      const res = await request(app)
        .post('/api/rewards')
        .send(rewardBody(user.id, running.id, { name: 'Fresh start', startDate: '2026-11-18' }));

      expect(res.status).toBe(201);
    });

    it('rejects abandoning twice', async () => {
      const { user, reward } = await setup();
      await abandon(reward.id, { userId: user.id, today: '2026-11-18' });

      const res = await abandon(reward.id, { userId: user.id, today: '2026-11-18' });

      expect(res.status).toBe(409);
    });

    it('rejects abandoning another User’s Reward with 403', async () => {
      const { reward } = await setup();
      const bob = await createUser('Bob');

      const res = await abandon(reward.id, { userId: bob.id, today: '2026-11-18' });

      expect(res.status).toBe(403);
    });

    it('bumps the user data-version token on edit and on abandon', async () => {
      const { user, reward } = await setup();
      const version = async () =>
        (await request(app).get(`/api/sync/version?userId=${user.id}`)).body.version;

      const before = await version();
      await edit(reward.id, { userId: user.id, today: '2026-11-18', name: 'Renamed' });
      const afterEdit = await version();
      await abandon(reward.id, { userId: user.id, today: '2026-11-18' });
      const afterAbandon = await version();

      expect(afterEdit).not.toBe(before);
      expect(afterAbandon).not.toBe(afterEdit);
    });
  });

  describe('when the Habit Definition can no longer carry the Reward', () => {
    async function setup() {
      const user = await createUser('Alice');
      const reading = await createHabit(user.id, { name: 'Reading', type: 'custom', positive: true });
      const created = await request(app)
        .post('/api/rewards')
        .send(rewardBody(user.id, reading.id, { startDate: '2026-11-16' }));
      return { user, reading, reward: created.body as Reward };
    }

    const active = async (userId: number) =>
      (await request(app).get(`/api/rewards?userId=${userId}&today=2026-11-25`)).body as Reward[];
    const history = async (userId: number) =>
      (await request(app).get(`/api/rewards/history?userId=${userId}`)).body as (Reward & {
        pot: number;
        habitName: string | null;
      })[];

    it('abandons the active Reward when a Custom habit is switched to negative', async () => {
      const { user, reading, reward } = await setup();

      const res = await request(app).put(`/api/habit-definitions/${reading.id}`).send({ positive: false });

      expect(res.status).toBe(200);
      expect(res.body.positive).toBe(false);
      expect(await active(user.id)).toEqual([]);
      expect(await history(user.id)).toMatchObject([
        { id: reward.id, status: 'abandoned', habitName: 'Reading' },
      ]);
    });

    it('keeps the Pot the Reward had reached when the habit turns negative', async () => {
      const { user, reading } = await setup();
      for (const d of ['16', '17', '18', '19']) {
        await request(app)
          .post('/api/entries')
          .send({
            userId: user.id,
            habitDefinitionId: reading.id,
            date: `2026-11-${d}`,
            recordedOn: `2026-11-${d}`,
            data: { number: 1 },
          });
      }

      await request(app).put(`/api/habit-definitions/${reading.id}`).send({ positive: false });

      expect(await history(user.id)).toMatchObject([{ status: 'abandoned', pot: 12 }]);
    });

    it('abandons the Reward and keeps it in the history when the habit is deleted', async () => {
      const { user, reading, reward } = await setup();

      const res = await request(app).delete(`/api/habit-definitions/${reading.id}`);

      expect(res.status).toBe(204);
      expect(await active(user.id)).toEqual([]);
      expect(await history(user.id)).toMatchObject([
        { id: reward.id, status: 'abandoned', habitDefinitionId: null, habitName: 'Reading' },
      ]);
    });

    it('leaves the Reward untouched when only the name or color changes', async () => {
      const { user, reading, reward } = await setup();

      await request(app).put(`/api/habit-definitions/${reading.id}`).send({ name: 'Reading books' });
      await request(app).put(`/api/habit-definitions/${reading.id}`).send({ color: '#3b82f6' });

      expect(await active(user.id)).toMatchObject([{ id: reward.id, status: 'active' }]);
      expect(await history(user.id)).toEqual([]);
    });

    it('does not touch the Rewards of other habits', async () => {
      const { user, reading } = await setup();
      const running = await createHabit(user.id, { name: 'Running', type: 'workout' });
      await request(app).post('/api/rewards').send(rewardBody(user.id, running.id, { name: 'Shoes' }));

      await request(app).put(`/api/habit-definitions/${reading.id}`).send({ positive: false });

      expect((await active(user.id)).map((r) => (r as { name?: string }).name)).toEqual(['Shoes']);
    });

    it('keeps the Pot the Reward reached when its habit is deleted completely', async () => {
      const { user, reading, reward } = await setup();
      for (const d of ['16', '17', '18', '19']) {
        await request(app)
          .post('/api/entries')
          .send({
            userId: user.id,
            habitDefinitionId: reading.id,
            date: `2026-11-${d}`,
            recordedOn: `2026-11-${d}`,
            data: { number: 1 },
          });
      }

      const res = await request(app).delete(`/api/habit-definitions/${reading.id}`);

      expect(res.status).toBe(204);
      expect(await active(user.id)).toEqual([]);
      expect(await history(user.id)).toMatchObject([
        { id: reward.id, status: 'abandoned', habitName: 'Reading', habitDefinitionId: null, pot: 12 },
      ]);
    });
  });

  describe('weekly transfer prompts', () => {
    // 2026-11-16 is a Monday. Week A = 16–22 settles on 11-23, week B = 23–29 on 11-30.
    async function setup(overrides = {}) {
      const user = await createUser('Alice');
      const running = await createHabit(user.id, { name: 'Running', type: 'workout' });
      const created = await request(app)
        .post('/api/rewards')
        .send(rewardBody(user.id, running.id, { startDate: '2026-11-16', ...overrides }));
      return { user, running, reward: created.body as Reward };
    }

    async function logDays(userId: number, habitId: number, dates: string[]) {
      for (const date of dates) {
        await request(app)
          .post('/api/entries')
          .send({ userId, habitDefinitionId: habitId, date, recordedOn: date, data: { duration: 30 } });
      }
    }

    const weekA5 = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20'];
    const weekB4 = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26'];
    const weekB5 = [...weekB4, '2026-11-27'];

    type Prompts = { weekStart: string; amount: number; transferred: boolean }[];
    const activePrompts = async (userId: number, today: string) =>
      ((await request(app).get(`/api/rewards?userId=${userId}&today=${today}`)).body[0]
        ?.prompts ?? []) as Prompts;
    const history = async (userId: number, today: string) =>
      (await request(app).get(`/api/rewards/history?userId=${userId}&today=${today}`)).body as (Reward & {
        prompts: Prompts;
      })[];

    it('gives a prompt for each Earning Week, for exactly what it earned', async () => {
      const { user, running } = await setup();
      await logDays(user.id, running.id, [...weekA5, ...weekB4]);

      expect(await activePrompts(user.id, '2026-11-30')).toEqual([
        { weekStart: '2026-11-16', amount: 15, transferred: false },
        { weekStart: '2026-11-23', amount: 12, transferred: false },
      ]);
    });

    it('gives no prompt for a week below the minimum', async () => {
      const { user, running } = await setup();
      await logDays(user.id, running.id, ['2026-11-16', '2026-11-17', '2026-11-18']);

      expect(await activePrompts(user.id, '2026-11-23')).toEqual([]);
    });

    it('caps the prompt of the final week and keeps it after the Reward is achieved', async () => {
      const { user, running } = await setup({ price: 20 });
      await logDays(user.id, running.id, [...weekA5, ...weekB5]);
      await request(app).post('/api/rewards/settle').send({ userId: user.id, today: '2026-11-30' });

      const [achieved] = await history(user.id, '2026-12-14');

      expect(achieved.status).toBe('achieved');
      expect(achieved.prompts).toEqual([
        { weekStart: '2026-11-16', amount: 15, transferred: false },
        { weekStart: '2026-11-23', amount: 5, transferred: false },
      ]);
    });

    it('keeps the prompts of an abandoned Reward, and asks for nothing after it was abandoned', async () => {
      const { user, running, reward } = await setup();
      await logDays(user.id, running.id, [...weekA5, ...weekB5]);
      // Abandoned on Tuesday of week B: week A has settled, week B has not.
      await request(app)
        .post(`/api/rewards/${reward.id}/abandon`)
        .send({ userId: user.id, today: '2026-11-24' });

      const [abandoned] = await history(user.id, '2026-12-14');

      expect(abandoned.prompts).toEqual([{ weekStart: '2026-11-16', amount: 15, transferred: false }]);
    });

    it('keeps the prompts of an auto-abandoned Reward when its habit turns negative', async () => {
      const user = await createUser('Alice');
      const reading = await createHabit(user.id, { name: 'Reading', type: 'custom' });
      await request(app)
        .post('/api/rewards')
        .send(rewardBody(user.id, reading.id, { startDate: '2026-11-16' }));
      await logDays(user.id, reading.id, weekA5);

      await request(app).put(`/api/habit-definitions/${reading.id}`).send({ positive: false });

      const [abandoned] = await history(user.id, '2026-12-14');
      expect(abandoned.prompts).toEqual([{ weekStart: '2026-11-16', amount: 15, transferred: false }]);
    });
  });

  describe('marking a transfer', () => {
    // 2026-11-16 is a Monday. Week A (5 days = 15) settles on 11-23, week B (4 days = 12) on 11-30.
    async function setup() {
      const user = await createUser('Alice');
      const running = await createHabit(user.id, { name: 'Running', type: 'workout' });
      const created = await request(app)
        .post('/api/rewards')
        .send(rewardBody(user.id, running.id, { startDate: '2026-11-16', price: 500 }));
      const reward = created.body as Reward;
      for (const date of [
        '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20',
        '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26',
      ]) {
        await request(app)
          .post('/api/entries')
          .send({ userId: user.id, habitDefinitionId: running.id, date, recordedOn: date, data: { duration: 30 } });
      }
      return { user, running, reward };
    }

    type P = { weekStart: string; amount: number; transferred: boolean };
    const mark = (id: number, body: Record<string, unknown>) =>
      request(app).post(`/api/rewards/${id}/transfers`).send(body);
    const active = async (userId: number) =>
      (await request(app).get(`/api/rewards?userId=${userId}&today=2026-11-30`)).body as (Reward & {
        pot: number;
        prompts: P[];
      })[];

    it('marks a prompt as transferred for its full amount, leaving the Pot unchanged', async () => {
      const { user, reward } = await setup();

      const res = await mark(reward.id, { userId: user.id, weekStart: '2026-11-16', today: '2026-11-30' });

      expect(res.status).toBe(201);
      expect(res.body).toEqual({ weekStart: '2026-11-16', amount: 15, transferred: true });
      const [after] = await active(user.id);
      expect(after.prompts).toEqual([
        { weekStart: '2026-11-16', amount: 15, transferred: true },
        { weekStart: '2026-11-23', amount: 12, transferred: false },
      ]);
      expect(after.pot).toBe(27);
    });

    it('does not let the client choose the amount', async () => {
      const { user, reward } = await setup();

      const res = await mark(reward.id, {
        userId: user.id,
        weekStart: '2026-11-16',
        today: '2026-11-30',
        amount: 1,
      });

      expect(res.body.amount).toBe(15);
    });

    it('rejects marking the same week twice with a conflict', async () => {
      const { user, reward } = await setup();
      await mark(reward.id, { userId: user.id, weekStart: '2026-11-16', today: '2026-11-30' });

      const res = await mark(reward.id, { userId: user.id, weekStart: '2026-11-16', today: '2026-11-30' });

      expect(res.status).toBe(409);
    });

    it('rejects a week that has no prompt', async () => {
      const { user, reward } = await setup();

      const res = await mark(reward.id, { userId: user.id, weekStart: '2026-11-09', today: '2026-11-30' });

      expect(res.status).toBe(400);
    });

    it('rejects a week that has not settled yet', async () => {
      const { user, reward } = await setup();

      const res = await mark(reward.id, { userId: user.id, weekStart: '2026-11-23', today: '2026-11-29' });

      expect(res.status).toBe(400);
    });

    it('rejects marking another User’s Reward with 403', async () => {
      const { reward } = await setup();
      const bob = await createUser('Bob');

      const res = await mark(reward.id, { userId: bob.id, weekStart: '2026-11-16', today: '2026-11-30' });

      expect(res.status).toBe(403);
    });

    it('returns 404 when the Reward does not exist', async () => {
      const user = await createUser('Alice');
      const res = await mark(9999, { userId: user.id, weekStart: '2026-11-16', today: '2026-11-30' });
      expect(res.status).toBe(404);
    });

    it('rejects a weekStart that is not a date', async () => {
      const { user, reward } = await setup();
      const res = await mark(reward.id, { userId: user.id, weekStart: 'last week', today: '2026-11-30' });
      expect(res.status).toBe(400);
    });

    it('marks the prompts of an abandoned Reward', async () => {
      const { user, reward } = await setup();
      await request(app)
        .post(`/api/rewards/${reward.id}/abandon`)
        .send({ userId: user.id, today: '2026-11-30' });

      const res = await mark(reward.id, { userId: user.id, weekStart: '2026-11-23', today: '2026-12-14' });

      expect(res.status).toBe(201);
      const history = (await request(app).get(`/api/rewards/history?userId=${user.id}&today=2026-12-14`))
        .body as { prompts: P[] }[];
      expect(history[0].prompts).toEqual([
        { weekStart: '2026-11-16', amount: 15, transferred: false },
        { weekStart: '2026-11-23', amount: 12, transferred: true },
      ]);
    });

    it('bumps the user data-version token', async () => {
      const { user, reward } = await setup();
      const before = (await request(app).get(`/api/sync/version?userId=${user.id}`)).body.version;

      await mark(reward.id, { userId: user.id, weekStart: '2026-11-16', today: '2026-11-30' });

      const after = (await request(app).get(`/api/sync/version?userId=${user.id}`)).body.version;
      expect(after).not.toBe(before);
    });
  });

  describe('recalculation never drops below what was transferred', () => {
    // 2026-11-16 is a Monday. Week A = 16–22 settles on 11-23, week B = 23–29 on 11-30. Tariff 3.
    const weekA = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20'];
    const weekB5 = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27'];

    async function setup(dates: string[]) {
      const user = await createUser('Alice');
      const running = await createHabit(user.id, { name: 'Running', type: 'workout' });
      const created = await request(app)
        .post('/api/rewards')
        .send(rewardBody(user.id, running.id, { startDate: '2026-11-16', price: 500 }));
      const reward = created.body as Reward;
      const entryIds: Record<string, number> = {};
      for (const date of dates) {
        const res = await request(app)
          .post('/api/entries')
          .send({ userId: user.id, habitDefinitionId: running.id, date, recordedOn: date, data: { duration: 30 } });
        entryIds[date] = res.body.id;
      }
      return { user, running, reward, entryIds };
    }

    type P = { weekStart: string; amount: number; transferred: boolean };
    const view = async (userId: number) =>
      (await request(app).get(`/api/rewards?userId=${userId}&today=2026-11-30`)).body[0] as Reward & {
        pot: number;
        prompts: P[];
      };
    const mark = (id: number, userId: number, weekStart: string) =>
      request(app).post(`/api/rewards/${id}/transfers`).send({ userId, weekStart, today: '2026-11-30' });
    const remove = (ids: number[]) => Promise.all(ids.map((id) => request(app).delete(`/api/entries/${id}`)));

    it('keeps the Pot at the transferred total when Entries are deleted', async () => {
      const { user, reward, entryIds } = await setup([...weekA, ...weekB5]);
      await mark(reward.id, user.id, '2026-11-16'); // 15 moved
      expect((await view(user.id)).pot).toBe(30);

      // Week A loses 2 days (below the minimum) and week B loses 3: derived drops to 0.
      await remove([
        entryIds['2026-11-16'],
        entryIds['2026-11-17'],
        entryIds['2026-11-23'],
        entryIds['2026-11-24'],
        entryIds['2026-11-25'],
      ]);

      const after = await view(user.id);
      expect(after.pot).toBe(15);
      expect(after.prompts).toEqual([{ weekStart: '2026-11-16', amount: 15, transferred: true }]);
    });

    it('lets the Pot rise above the floor again when Entries bring it back', async () => {
      const { user, reward, entryIds } = await setup([...weekA, ...weekB5]);
      await mark(reward.id, user.id, '2026-11-16');
      await remove(Object.values(entryIds));

      expect((await view(user.id)).pot).toBe(15);

      for (const date of weekB5) {
        await request(app)
          .post('/api/entries')
          .send({ userId: user.id, habitDefinitionId: reward.habitDefinitionId, date, recordedOn: date, data: { duration: 30 } });
      }
      expect((await view(user.id)).pot).toBe(15); // derived 15 = floor
    });

    it('shrinks an unmarked prompt with the Entries of its week', async () => {
      const { user, entryIds } = await setup(weekA);

      await remove([entryIds['2026-11-20']]);

      expect((await view(user.id)).prompts).toEqual([
        { weekStart: '2026-11-16', amount: 12, transferred: false },
      ]);
    });

    it('removes an unmarked prompt when its week falls below the minimum', async () => {
      const { user, entryIds } = await setup(weekA.slice(0, 4)); // exactly 4 Complete Days

      expect((await view(user.id)).prompts).toHaveLength(1);
      await remove([entryIds['2026-11-19']]);

      expect((await view(user.id)).prompts).toEqual([]);
      expect((await view(user.id)).pot).toBe(0);
    });

    it('never alters a marked prompt when the Entries of its week change', async () => {
      const { user, reward, entryIds } = await setup(weekA);
      await mark(reward.id, user.id, '2026-11-16');

      await remove([entryIds['2026-11-20'], entryIds['2026-11-19']]);

      expect((await view(user.id)).prompts).toEqual([
        { weekStart: '2026-11-16', amount: 15, transferred: true },
      ]);
    });

    it('applies the floor when an Entry is re-dated out of its week', async () => {
      const { user, reward, entryIds } = await setup(weekA.slice(0, 4)); // 4 days = 12
      await mark(reward.id, user.id, '2026-11-16');

      // Re-dated into a window long past: the week drops to 3 Complete Days.
      await request(app)
        .put(`/api/entries/${entryIds['2026-11-19']}`)
        .send({ date: '2026-11-04', data: { duration: 30 }, recordedOn: '2026-11-30' });

      const after = await view(user.id);
      expect(after.pot).toBe(12);
      expect(after.prompts).toEqual([{ weekStart: '2026-11-16', amount: 12, transferred: true }]);
    });

    it('keeps the floor in the Pot an abandoned Reward ends at', async () => {
      const { user, reward, entryIds } = await setup(weekA);
      await mark(reward.id, user.id, '2026-11-16');
      await remove(Object.values(entryIds));

      await request(app)
        .post(`/api/rewards/${reward.id}/abandon`)
        .send({ userId: user.id, today: '2026-11-30' });

      const history = (await request(app).get(`/api/rewards/history?userId=${user.id}&today=2026-11-30`))
        .body as { pot: number }[];
      expect(history[0].pot).toBe(15);
    });
  });
});
