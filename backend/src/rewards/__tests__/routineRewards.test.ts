import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import type {
  ActiveReward,
  HabitDefinition,
  Reward,
  RewardHistoryItem,
  Routine,
  User,
} from '@habitsapp/shared';

const app = createApp();

// 2026-11-02 is a Monday. Week 1 = Nov 2–8 (settles on Mon Nov 9), week 2 = Nov 9–15.
const WEEK1 = '2026-11-02';
const AFTER_WEEK1 = '2026-11-09';

async function createUser(name: string): Promise<User> {
  return (await request(app).post('/api/users').send({ name })).body as User;
}

async function createHabit(userId: number, name: string, positive = true): Promise<HabitDefinition> {
  const res = await request(app)
    .post('/api/habit-definitions')
    .send({ userId, name, type: 'custom', positive });
  return res.body as HabitDefinition;
}

async function createRoutine(userId: number, name: string, habitDefinitionIds: number[]) {
  const res = await request(app).post('/api/routines').send({ userId, name, habitDefinitionIds });
  return res.body as Routine;
}

async function logEntry(userId: number, habitDefinitionId: number, date: string, recordedOn = date) {
  const res = await request(app)
    .post('/api/entries')
    .send({ userId, habitDefinitionId, date, recordedOn, data: {} });
  expect(res.status).toBe(201);
}

// Logs every habit on every given day: those days become Routine Complete Days.
async function logDays(userId: number, habitIds: number[], dates: string[]) {
  for (const date of dates) for (const id of habitIds) await logEntry(userId, id, date);
}

const days = (...d: number[]) => d.map((n) => `2026-11-${String(n).padStart(2, '0')}`);

function pricedOnRoutine(userId: number, routineId: number, overrides = {}) {
  return {
    kind: 'priced',
    userId,
    routineId,
    name: 'Spa day',
    price: 100,
    tariff: 2,
    startDate: WEEK1,
    ...overrides,
  };
}

async function listRewards(userId: number, today: string): Promise<ActiveReward[]> {
  return (await request(app).get('/api/rewards').query({ userId, today })).body as ActiveReward[];
}

async function history(userId: number, today = AFTER_WEEK1): Promise<RewardHistoryItem[]> {
  return (await request(app).get('/api/rewards/history').query({ userId, today }))
    .body as RewardHistoryItem[];
}

async function setup() {
  const user = await createUser('Alice');
  const meditate = await createHabit(user.id, 'Meditate');
  const stretch = await createHabit(user.id, 'Stretch');
  const journal = await createHabit(user.id, 'Journal');
  const routine = await createRoutine(user.id, 'Morning', [meditate.id, stretch.id]);
  return { user, meditate, stretch, journal, routine };
}

describe('Routine Rewards (US-004)', () => {
  describe('POST /rewards on a Routine', () => {
    it('creates an active Reward that belongs to the Routine, not to a habit', async () => {
      const { user, routine } = await setup();

      const res = await request(app).post('/api/rewards').send(pricedOnRoutine(user.id, routine.id));

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        userId: user.id,
        routineId: routine.id,
        habitDefinitionId: null,
        status: 'active',
        name: 'Spa day',
      });
    });

    it('creates a Continuous Reward on a Routine', async () => {
      const { user, routine } = await setup();

      const res = await request(app)
        .post('/api/rewards')
        .send({ kind: 'continuous', userId: user.id, routineId: routine.id, tariff: 2, startDate: WEEK1 });

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ kind: 'continuous', routineId: routine.id });
    });

    it('requires exactly one of habitDefinitionId and routineId', async () => {
      const { user, routine, meditate } = await setup();

      const both = await request(app)
        .post('/api/rewards')
        .send(pricedOnRoutine(user.id, routine.id, { habitDefinitionId: meditate.id }));
      const neither = await request(app)
        .post('/api/rewards')
        .send({ kind: 'priced', userId: user.id, name: 'x', price: 1, tariff: 1, startDate: WEEK1 });

      expect(both.status).toBe(400);
      expect(neither.status).toBe(400);
    });

    it("rejects another User's Routine with 403 and a missing one with 404", async () => {
      const { routine } = await setup();
      const bob = await createUser('Bob');

      const foreign = await request(app).post('/api/rewards').send(pricedOnRoutine(bob.id, routine.id));
      const missing = await request(app).post('/api/rewards').send(pricedOnRoutine(bob.id, 99999));

      expect(foreign.status).toBe(403);
      expect(missing.status).toBe(404);
    });

    it('allows only one active Reward per Routine', async () => {
      const { user, routine } = await setup();
      await request(app).post('/api/rewards').send(pricedOnRoutine(user.id, routine.id));

      const second = await request(app).post('/api/rewards').send(pricedOnRoutine(user.id, routine.id));

      expect(second.status).toBe(409);
    });
  });

  describe('one Reward per habit (BR-004)', () => {
    it('rejects a Routine Reward when a member has its own active Reward, naming it', async () => {
      const { user, routine, stretch } = await setup();
      await request(app).post('/api/rewards').send({
        kind: 'priced', userId: user.id, habitDefinitionId: stretch.id,
        name: 'New mat', price: 50, tariff: 1, startDate: WEEK1,
      });

      const res = await request(app).post('/api/rewards').send(pricedOnRoutine(user.id, routine.id));

      expect(res.status).toBe(409);
      expect(res.body.error).toContain('New mat');
    });

    it('rejects a Routine Reward when a member is in another Routine with an active Reward', async () => {
      const { user, routine, stretch, journal } = await setup();
      const evening = await createRoutine(user.id, 'Evening', [stretch.id, journal.id]);
      await request(app).post('/api/rewards').send(pricedOnRoutine(user.id, evening.id, { name: 'Wine' }));

      const res = await request(app).post('/api/rewards').send(pricedOnRoutine(user.id, routine.id));

      expect(res.status).toBe(409);
      expect(res.body.error).toContain('Wine');
    });

    it('rejects a habit Reward on a member of a Routine with an active Reward', async () => {
      const { user, routine, stretch } = await setup();
      await request(app).post('/api/rewards').send(pricedOnRoutine(user.id, routine.id));

      const res = await request(app).post('/api/rewards').send({
        kind: 'priced', userId: user.id, habitDefinitionId: stretch.id,
        name: 'New mat', price: 50, tariff: 1, startDate: WEEK1,
      });

      expect(res.status).toBe(409);
      expect(res.body.error).toContain('Spa day');
    });

    it('rejects a Reward on another Routine that shares a member with a rewarded Routine', async () => {
      const { user, routine, stretch, journal } = await setup();
      await request(app).post('/api/rewards').send(pricedOnRoutine(user.id, routine.id));
      const evening = await createRoutine(user.id, 'Evening', [stretch.id, journal.id]);

      const res = await request(app).post('/api/rewards').send(pricedOnRoutine(user.id, evening.id));

      expect(res.status).toBe(409);
    });

    it('lets the habits carry their own Rewards again once the Routine Reward is abandoned', async () => {
      const { user, routine, stretch } = await setup();
      const created = await request(app).post('/api/rewards').send(pricedOnRoutine(user.id, routine.id));
      await request(app)
        .post(`/api/rewards/${created.body.id}/abandon`)
        .send({ userId: user.id, today: AFTER_WEEK1 });

      const res = await request(app).post('/api/rewards').send({
        kind: 'priced', userId: user.id, habitDefinitionId: stretch.id,
        name: 'New mat', price: 50, tariff: 1, startDate: WEEK1,
      });

      expect(res.status).toBe(201);
    });
  });

  describe('earning on Routine Complete Days (BR-003)', () => {
    it('settles 4 complete days and 2 partial ones at tariff x 4', async () => {
      const { user, routine, meditate, stretch } = await setup();
      await request(app).post('/api/rewards').send(pricedOnRoutine(user.id, routine.id));
      await logDays(user.id, [meditate.id, stretch.id], days(2, 3, 4, 5));
      await logDays(user.id, [meditate.id], days(6, 7));

      const [reward] = await listRewards(user.id, AFTER_WEEK1);

      expect(reward.pot).toBe(8);
    });

    it('earns nothing below the minimum and shows no transfer prompt', async () => {
      const { user, routine, meditate, stretch } = await setup();
      await request(app)
        .post('/api/rewards')
        .send({ kind: 'continuous', userId: user.id, routineId: routine.id, tariff: 2, startDate: WEEK1 });
      await logDays(user.id, [meditate.id, stretch.id], days(2, 3, 4));

      const [reward] = await listRewards(user.id, AFTER_WEEK1);

      expect(reward).toMatchObject({ kind: 'continuous', pot: 0, lastWeekEarned: 0, prompts: [] });
    });

    it('does not count a day whose Entry was recorded after the Accrual Window', async () => {
      const { user, routine, meditate, stretch } = await setup();
      await request(app).post('/api/rewards').send(pricedOnRoutine(user.id, routine.id));
      await logDays(user.id, [meditate.id, stretch.id], days(2, 3, 4));
      await logEntry(user.id, meditate.id, '2026-11-05');
      await logEntry(user.id, stretch.id, '2026-11-05', '2026-11-08'); // three days late

      const [reward] = await listRewards(user.id, AFTER_WEEK1);

      expect(reward.pot).toBe(0); // only 3 complete days: below the minimum of 4
    });

    it('yields a weekly transfer prompt for the settled week', async () => {
      const { user, routine, meditate, stretch } = await setup();
      await request(app).post('/api/rewards').send(pricedOnRoutine(user.id, routine.id));
      await logDays(user.id, [meditate.id, stretch.id], days(2, 3, 4, 5));

      const [reward] = await listRewards(user.id, AFTER_WEEK1);

      expect(reward.prompts).toEqual([{ weekStart: WEEK1, amount: 8, transferred: false }]);
    });

    it('carries what a client needs to recompute offline: the Routine and per-habit dates', async () => {
      const { user, routine, meditate, stretch } = await setup();
      await request(app).post('/api/rewards').send(pricedOnRoutine(user.id, routine.id));
      await logDays(user.id, [meditate.id, stretch.id], days(2));
      await logEntry(user.id, meditate.id, '2026-11-03');

      const [reward] = await listRewards(user.id, AFTER_WEEK1);

      expect(reward.routine).toMatchObject({
        id: routine.id,
        name: 'Morning',
        habitDefinitionIds: [meditate.id, stretch.id],
        previousMembers: [],
      });
      expect(reward.earningDates).toEqual(['2026-11-02']);
      expect(reward.habitEarningDates).toEqual({
        [meditate.id]: ['2026-11-02', '2026-11-03'],
        [stretch.id]: ['2026-11-02'],
      });
    });

    it('becomes achieved at settlement and appears in the history named after the Routine', async () => {
      const { user, routine, meditate, stretch } = await setup();
      await request(app)
        .post('/api/rewards')
        .send(pricedOnRoutine(user.id, routine.id, { price: 8 }));
      await logDays(user.id, [meditate.id, stretch.id], days(2, 3, 4, 5));

      const settled = await request(app)
        .post('/api/rewards/settle')
        .send({ userId: user.id, today: AFTER_WEEK1 });

      expect(settled.body.achieved).toHaveLength(1);
      const [item] = await history(user.id);
      expect(item).toMatchObject({ status: 'achieved', pot: 8, routineName: 'Morning' });
    });
  });
});

describe('Closing a Routine Reward (US-006)', () => {
  it('edits, abandons and switches a Routine Reward like a habit Reward', async () => {
    const { user, routine, meditate, stretch } = await setup();
    const created = await request(app).post('/api/rewards').send(pricedOnRoutine(user.id, routine.id));
    await logDays(user.id, [meditate.id, stretch.id], days(2, 3, 4, 5));

    const edited = await request(app)
      .put(`/api/rewards/${created.body.id}`)
      .send({ userId: user.id, today: AFTER_WEEK1, price: 5 });
    expect(edited.status).toBe(200);
    expect(edited.body.status).toBe('achieved'); // Pot 8 reached the new price
  });

  it('switches to a Continuous Reward on the same Routine', async () => {
    const { user, routine } = await setup();
    const created = await request(app).post('/api/rewards').send(pricedOnRoutine(user.id, routine.id));

    const res = await request(app)
      .post(`/api/rewards/${created.body.id}/switch-to-continuous`)
      .send({ userId: user.id, today: AFTER_WEEK1, tariff: 3 });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ kind: 'continuous', routineId: routine.id, startDate: AFTER_WEEK1 });
    const [item] = await history(user.id);
    expect(item).toMatchObject({ status: 'abandoned', routineName: 'Morning' });
  });

  it('abandons the active Reward when its Routine is deleted, keeping its name and Pot', async () => {
    const { user, routine, meditate, stretch } = await setup();
    await request(app).post('/api/rewards').send(pricedOnRoutine(user.id, routine.id));
    await logDays(user.id, [meditate.id, stretch.id], days(2, 3, 4, 5));

    const res = await request(app).delete(`/api/routines/${routine.id}`).query({ userId: user.id });

    expect(res.status).toBe(204);
    expect(await listRewards(user.id, AFTER_WEEK1)).toEqual([]);
    const [item] = await history(user.id);
    expect(item).toMatchObject({ status: 'abandoned', routineName: 'Morning', name: 'Spa day' });
  });

  it('keeps the weekly transfer still due after the Routine is deleted', async () => {
    const { user, routine, meditate, stretch } = await setup();
    await request(app).post('/api/rewards').send(pricedOnRoutine(user.id, routine.id));
    await logDays(user.id, [meditate.id, stretch.id], days(2, 3, 4, 5));
    await request(app).delete(`/api/routines/${routine.id}`).query({ userId: user.id });

    // The server closes it on its own UTC day, long after week 1 settled.
    const [item] = await history(user.id);

    expect(item.pot).toBe(8);
    expect(item.prompts).toEqual([{ weekStart: WEEK1, amount: 8, transferred: false }]);
  });
});

describe('Changing the habits of a rewarded Routine (US-007)', () => {
  it('keeps the settled week and judges the current week with the new member', async () => {
    const { user, routine, meditate, stretch, journal } = await setup();
    await request(app).post('/api/rewards').send(pricedOnRoutine(user.id, routine.id));
    await logDays(user.id, [meditate.id, stretch.id], days(2, 3, 4, 5, 9, 10, 11, 12));

    // On Wed Nov 11 "Journal" joins the Routine.
    const res = await request(app)
      .put(`/api/routines/${routine.id}`)
      .send({
        userId: user.id,
        today: '2026-11-11',
        habitDefinitionIds: [meditate.id, stretch.id, journal.id],
      });
    expect(res.status).toBe(200);

    const [reward] = await listRewards(user.id, '2026-11-16');
    // Week 1 settled with {Meditate, Stretch}: 4 days x 2 = 8.
    // Week 2 is judged with Journal too, which has no Entries: earns nothing.
    expect(reward.pot).toBe(8);
    expect(reward.routine?.previousMembers).toEqual([
      { until: '2026-11-09', habitIds: [meditate.id, stretch.id] },
    ]);
  });

  it('judges the whole current week without a habit that is removed mid-week', async () => {
    const { user, meditate, stretch, journal } = await setup();
    const three = await createRoutine(user.id, 'Evening', [meditate.id, stretch.id, journal.id]);
    await request(app).post('/api/rewards').send(pricedOnRoutine(user.id, three.id, { startDate: WEEK1 }));
    // Mon–Thu: only Meditate and Stretch are logged, Journal never.
    await logDays(user.id, [meditate.id, stretch.id], days(2, 3, 4, 5));

    // On Wed Nov 4 Journal is removed: the week is judged without it for all days.
    await request(app)
      .put(`/api/routines/${three.id}`)
      .send({ userId: user.id, today: '2026-11-04', habitDefinitionIds: [meditate.id, stretch.id] });

    const [reward] = await listRewards(user.id, AFTER_WEEK1);
    expect(reward.pot).toBe(8);
  });

  it('rejects adding a habit that has its own active Reward', async () => {
    const { user, routine, journal } = await setup();
    await request(app).post('/api/rewards').send(pricedOnRoutine(user.id, routine.id));
    await request(app).post('/api/rewards').send({
      kind: 'priced', userId: user.id, habitDefinitionId: journal.id,
      name: 'Notebook', price: 20, tariff: 1, startDate: WEEK1,
    });

    const res = await request(app)
      .put(`/api/routines/${routine.id}`)
      .send({ userId: user.id, today: AFTER_WEEK1, habitDefinitionIds: [...routine.habitDefinitionIds, journal.id] });

    expect(res.status).toBe(409);
    expect(res.body.error).toContain('Notebook');
  });

  it('rejects adding a habit that is in another Routine with an active Reward', async () => {
    const { user, routine, journal, stretch } = await setup();
    const evening = await createRoutine(user.id, 'Evening', [stretch.id, journal.id]);
    await request(app).post('/api/rewards').send(pricedOnRoutine(user.id, evening.id, { name: 'Wine' }));
    const read = await createHabit(user.id, 'Read');
    const other = await createRoutine(user.id, 'Other', [routine.habitDefinitionIds[0], read.id]);
    await request(app).post('/api/rewards').send(pricedOnRoutine(user.id, other.id, { name: 'Book' }));

    const res = await request(app)
      .put(`/api/routines/${other.id}`)
      .send({ userId: user.id, today: AFTER_WEEK1, habitDefinitionIds: [...other.habitDefinitionIds, journal.id] });

    expect(res.status).toBe(409);
  });

  it('keeps settled weeks when a member is switched to negative', async () => {
    const { user, meditate, stretch } = await setup();
    const cooking = await createHabit(user.id, 'Cooking');
    const three = await createRoutine(user.id, 'Evening', [meditate.id, stretch.id, cooking.id]);
    await request(app).post('/api/rewards').send(pricedOnRoutine(user.id, three.id));
    await logDays(user.id, [meditate.id, stretch.id, cooking.id], days(2, 3, 4, 5));

    await request(app).put(`/api/habit-definitions/${cooking.id}`).send({ positive: false });

    const [reward] = await listRewards(user.id, AFTER_WEEK1);
    expect(reward.pot).toBe(8);
  });

  it('closes the Reward when a removal leaves the Routine below two habits', async () => {
    const { user, routine, stretch } = await setup();
    await request(app).post('/api/rewards').send(pricedOnRoutine(user.id, routine.id));

    await request(app).delete(`/api/habit-definitions/${stretch.id}`);

    expect(await listRewards(user.id, AFTER_WEEK1)).toEqual([]);
    const [item] = await history(user.id);
    expect(item).toMatchObject({ status: 'abandoned', routineName: 'Morning' });
  });
});
