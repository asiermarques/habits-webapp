import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import type { HabitDefinition, Reward, User } from '@habitsapp/shared';

const app = createApp();

// 2026-11-16 is a Monday. Week A = 16–22 settles on 11-23, B on 11-30, C on 12-07.
const WEEK_A = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20'];
const WEEK_B = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26'];

type Prompt = { weekStart: string; amount: number; transferred: boolean };
type Listed = Reward & { pot: number; lastWeekEarned?: number; prompts: Prompt[] };

async function setup(habit: { type?: string; positive?: boolean } = {}) {
  const user = (await request(app).post('/api/users').send({ name: 'Alice' })).body as User;
  const running = (
    await request(app)
      .post('/api/habit-definitions')
      .send({ userId: user.id, name: 'Running', type: habit.type ?? 'workout', ...habit })
  ).body as HabitDefinition;
  return { user, running };
}

const continuousBody = (userId: number, habitDefinitionId: number, overrides = {}) => ({
  kind: 'continuous',
  userId,
  habitDefinitionId,
  tariff: 3,
  startDate: '2026-11-16',
  ...overrides,
});

async function createContinuous(userId: number, habitId: number, overrides = {}) {
  const res = await request(app).post('/api/rewards').send(continuousBody(userId, habitId, overrides));
  return res.body as Reward;
}

// Logs one Entry per date and returns their ids by date.
async function logDays(userId: number, habitId: number, dates: string[]) {
  const ids: Record<string, number> = {};
  for (const date of dates) {
    const res = await request(app)
      .post('/api/entries')
      .send({ userId, habitDefinitionId: habitId, date, recordedOn: date, data: { duration: 30 } });
    ids[date] = res.body.id;
  }
  return ids;
}

const active = async (userId: number, today: string) =>
  (await request(app).get(`/api/rewards?userId=${userId}&today=${today}`)).body as Listed[];
const history = async (userId: number, today: string) =>
  (await request(app).get(`/api/rewards/history?userId=${userId}&today=${today}`)).body as (Listed & {
    habitName: string | null;
  })[];
const mark = (userId: number, rewardId: number, weekStart: string, today: string) =>
  request(app).post(`/api/rewards/${rewardId}/transfers`).send({ userId, weekStart, today });

describe('Continuous Reward (US-001)', () => {
  it('is created with only a Tariff, no name and no price', async () => {
    const { user, running } = await setup();

    const res = await request(app).post('/api/rewards').send(continuousBody(user.id, running.id));

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ kind: 'continuous', tariff: 3, status: 'active' });
    expect(res.body).not.toHaveProperty('name');
    expect(res.body).not.toHaveProperty('price');
  });

  it('rejects a non-positive Tariff', async () => {
    const { user, running } = await setup();
    const res = await request(app)
      .post('/api/rewards')
      .send(continuousBody(user.id, running.id, { tariff: 0 }));
    expect(res.status).toBe(400);
  });

  it('rejects a Negative Habit and creates nothing', async () => {
    const { user } = await setup();
    const fastFood = (
      await request(app)
        .post('/api/habit-definitions')
        .send({ userId: user.id, name: 'Fast food', type: 'custom', positive: false })
    ).body as HabitDefinition;

    const res = await request(app).post('/api/rewards').send(continuousBody(user.id, fastFood.id));

    expect(res.status).toBe(400);
    expect(await active(user.id, '2026-11-16')).toEqual([]);
  });

  it('refuses a second Reward of either kind while one is active', async () => {
    const { user, running } = await setup();
    await createContinuous(user.id, running.id);

    const another = await request(app).post('/api/rewards').send(continuousBody(user.id, running.id));
    const priced = await request(app)
      .post('/api/rewards')
      .send({ userId: user.id, habitDefinitionId: running.id, name: 'X', price: 10, tariff: 1, startDate: '2026-11-16' });

    expect(another.status).toBe(409);
    expect(priced.status).toBe(409);
  });

  it("rejects another User's habit", async () => {
    const { running } = await setup();
    const bob = (await request(app).post('/api/users').send({ name: 'Bob' })).body as User;
    const res = await request(app).post('/api/rewards').send(continuousBody(bob.id, running.id));
    expect(res.status).toBe(403);
  });

  it('lists with 0 earned last week before any week settles', async () => {
    const { user, running } = await setup();
    await createContinuous(user.id, running.id);

    const [listed] = await active(user.id, '2026-11-18');

    expect(listed).toMatchObject({ kind: 'continuous', pot: 0, lastWeekEarned: 0, prompts: [] });
    expect(listed).not.toHaveProperty('price');
  });

  it('shows what the last settled week earned', async () => {
    const { user, running } = await setup();
    await createContinuous(user.id, running.id);
    await logDays(user.id, running.id, WEEK_A);

    expect((await active(user.id, '2026-11-23'))[0].lastWeekEarned).toBe(15);
  });

  it('shows 0 when the last settled week is below the minimum', async () => {
    const { user, running } = await setup();
    await createContinuous(user.id, running.id);
    await logDays(user.id, running.id, WEEK_A.slice(0, 3));

    expect((await active(user.id, '2026-11-23'))[0].lastWeekEarned).toBe(0);
  });

  it('is never achieved, however much it earned', async () => {
    const { user, running } = await setup();
    await createContinuous(user.id, running.id, { tariff: 500 });
    await logDays(user.id, running.id, WEEK_A);

    const settle = await request(app)
      .post('/api/rewards/settle')
      .send({ userId: user.id, today: '2026-11-23' });

    expect(settle.body).toEqual({ achieved: [] });
    const [listed] = await active(user.id, '2026-11-23');
    expect(listed).toMatchObject({ status: 'active', pot: 2500 });
  });
});

describe('Continuous Reward prompts (US-002)', () => {
  it('asks for exactly what each Earning Week earned, uncapped', async () => {
    const { user, running } = await setup();
    await createContinuous(user.id, running.id);
    await logDays(user.id, running.id, [...WEEK_A, ...WEEK_B]);

    const [listed] = await active(user.id, '2026-11-30');

    expect(listed.prompts).toEqual([
      { weekStart: '2026-11-16', amount: 15, transferred: false },
      { weekStart: '2026-11-23', amount: 12, transferred: false },
    ]);
    expect(listed.pot).toBe(27);
  });

  it('asks for nothing for a week below the minimum', async () => {
    const { user, running } = await setup();
    await createContinuous(user.id, running.id);
    await logDays(user.id, running.id, WEEK_A.slice(0, 3));
    expect((await active(user.id, '2026-11-23'))[0].prompts).toEqual([]);
  });

  it('marks a prompt as transferred without changing what was earned', async () => {
    const { user, running } = await setup();
    const reward = await createContinuous(user.id, running.id);
    await logDays(user.id, running.id, [...WEEK_A, ...WEEK_B]);

    const res = await mark(user.id, reward.id, '2026-11-16', '2026-11-30');

    expect(res.status).toBe(201);
    const [listed] = await active(user.id, '2026-11-30');
    expect(listed.prompts).toEqual([
      { weekStart: '2026-11-16', amount: 15, transferred: true },
      { weekStart: '2026-11-23', amount: 12, transferred: false },
    ]);
    expect(listed.pot).toBe(27);
    expect((await mark(user.id, reward.id, '2026-11-16', '2026-11-30')).status).toBe(409);
  });

  it('never alters a marked prompt, nor drops the total below it, when the log is corrected', async () => {
    const { user, running } = await setup();
    const reward = await createContinuous(user.id, running.id);
    const ids = await logDays(user.id, running.id, WEEK_A);
    await mark(user.id, reward.id, '2026-11-16', '2026-11-23');
    for (const date of ['2026-11-16', '2026-11-17']) await request(app).delete(`/api/entries/${ids[date]}`);

    const [listed] = await active(user.id, '2026-11-23');

    expect(listed.prompts).toEqual([{ weekStart: '2026-11-16', amount: 15, transferred: true }]);
    expect(listed.pot).toBe(15);
  });
});

describe('Edit the Tariff of a Continuous Reward (US-004)', () => {
  it('reaches only weeks that have not settled', async () => {
    const { user, running } = await setup();
    const reward = await createContinuous(user.id, running.id);
    await logDays(user.id, running.id, [...WEEK_A, ...WEEK_B]);

    const res = await request(app)
      .put(`/api/rewards/${reward.id}`)
      .send({ userId: user.id, today: '2026-11-25', tariff: 5 });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ kind: 'continuous', tariff: 5 });
    const [listed] = await active(user.id, '2026-11-30');
    expect(listed.prompts.map((p) => p.amount)).toEqual([15, 20]);
  });

  it('keeps a marked prompt unchanged', async () => {
    const { user, running } = await setup();
    const reward = await createContinuous(user.id, running.id);
    await logDays(user.id, running.id, WEEK_A);
    await mark(user.id, reward.id, '2026-11-16', '2026-11-23');

    await request(app)
      .put(`/api/rewards/${reward.id}`)
      .send({ userId: user.id, today: '2026-11-24', tariff: 9 });

    expect((await active(user.id, '2026-11-24'))[0].prompts[0]).toMatchObject({ amount: 15, transferred: true });
  });

  it('rejects a Tariff of 0 and leaves it unchanged', async () => {
    const { user, running } = await setup();
    const reward = await createContinuous(user.id, running.id);

    const res = await request(app)
      .put(`/api/rewards/${reward.id}`)
      .send({ userId: user.id, today: '2026-11-24', tariff: 0 });

    expect(res.status).toBe(400);
    expect((await active(user.id, '2026-11-24'))[0].tariff).toBe(3);
  });

  it('rejects a name or a price on their own', async () => {
    const { user, running } = await setup();
    const reward = await createContinuous(user.id, running.id);

    const nameOnly = await request(app)
      .put(`/api/rewards/${reward.id}`)
      .send({ userId: user.id, today: '2026-11-24', name: 'Trainers' });
    const priceOnly = await request(app)
      .put(`/api/rewards/${reward.id}`)
      .send({ userId: user.id, today: '2026-11-24', price: 80 });

    expect(nameOnly.status).toBe(400);
    expect(priceOnly.status).toBe(400);
  });
});

describe('Abandon a Continuous Reward (US-005)', () => {
  async function earned42() {
    // Tariff 3: week A (5 days) = 15, week B (4 days) = 12, week C (5 days) = 15 → 42.
    const { user, running } = await setup();
    const reward = await createContinuous(user.id, running.id);
    const weekC = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'];
    const ids = await logDays(user.id, running.id, [...WEEK_A, ...WEEK_B, ...weekC]);
    await mark(user.id, reward.id, '2026-11-16', '2026-12-07');
    await mark(user.id, reward.id, '2026-11-23', '2026-12-07');
    return { user, running, reward, ids };
  }

  it('moves it to the history with the total it earned and its unmarked prompts', async () => {
    const { user, reward } = await earned42();

    const res = await request(app)
      .post(`/api/rewards/${reward.id}/abandon`)
      .send({ userId: user.id, today: '2026-12-07' });

    expect(res.status).toBe(200);
    expect(await active(user.id, '2026-12-07')).toEqual([]);
    const [item] = await history(user.id, '2026-12-07');
    expect(item).toMatchObject({ kind: 'continuous', status: 'abandoned', pot: 42, habitName: 'Running' });
    expect(item.prompts.filter((p) => !p.transferred)).toEqual([
      { weekStart: '2026-11-30', amount: 15, transferred: false },
    ]);
  });

  it('keeps its total after later Entry edits', async () => {
    const { user, reward, ids } = await earned42();
    await request(app).post(`/api/rewards/${reward.id}/abandon`).send({ userId: user.id, today: '2026-12-07' });
    for (const date of Object.keys(ids).filter((d) => d >= '2026-11-30')) {
      await request(app).delete(`/api/entries/${ids[date]}`);
    }

    expect((await history(user.id, '2026-12-07'))[0].pot).toBe(42);
  });

  it('accepts a new Reward of either kind afterwards', async () => {
    const { user, running, reward } = await earned42();
    await request(app).post(`/api/rewards/${reward.id}/abandon`).send({ userId: user.id, today: '2026-12-07' });

    const res = await request(app)
      .post('/api/rewards')
      .send(continuousBody(user.id, running.id, { startDate: '2026-12-07' }));
    expect(res.status).toBe(201);
  });

  it('is abandoned automatically when a Custom habit turns negative, keeping its prompts', async () => {
    const { user, running } = await setup({ type: 'custom', positive: true });
    await createContinuous(user.id, running.id);
    await logDays(user.id, running.id, WEEK_A);

    const res = await request(app)
      .put(`/api/habit-definitions/${running.id}`)
      .send({ userId: user.id, positive: false });
    expect(res.status).toBe(200);

    expect(await active(user.id, '2026-11-23')).toEqual([]);
    const [item] = await history(user.id, '2026-11-23');
    expect(item).toMatchObject({ kind: 'continuous', status: 'abandoned' });
    expect(item.prompts).toEqual([{ weekStart: '2026-11-16', amount: 15, transferred: false }]);
  });

  it('is abandoned automatically when its habit is deleted', async () => {
    const { user, running } = await setup();
    await createContinuous(user.id, running.id);

    await request(app).delete(`/api/habit-definitions/${running.id}?userId=${user.id}`);

    expect(await active(user.id, '2026-11-18')).toEqual([]);
    expect(await history(user.id, '2026-11-18')).toHaveLength(1);
  });
});

describe('Give a Continuous Reward a name and a price (US-006)', () => {
  // Three settled weeks of 30 (tariff 5, 6 days each); returns the reward.
  async function threeWeeksOf30() {
    const { user, running } = await setup();
    const reward = await createContinuous(user.id, running.id, { tariff: 5 });
    const days = (monday: string) =>
      [0, 1, 2, 3, 4, 5].map((i) =>
        new Date(Date.parse(`${monday}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10),
      );
    await logDays(user.id, running.id, [...days('2026-11-16'), ...days('2026-11-23'), ...days('2026-11-30')]);
    return { user, running, reward };
  }
  const give = (userId: number, id: number, price: number, today = '2026-12-07') =>
    request(app).put(`/api/rewards/${id}`).send({ userId, today, name: 'Trainers', price });

  it('keeps the same Reward and its history and becomes a Priced Reward', async () => {
    const { user, reward } = await threeWeeksOf30();
    await mark(user.id, reward.id, '2026-11-16', '2026-12-07');

    const res = await give(user.id, reward.id, 120);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: reward.id, kind: 'priced', name: 'Trainers', price: 120, status: 'active' });
    const [listed] = await active(user.id, '2026-12-07');
    expect(listed).toMatchObject({ kind: 'priced', pot: 90 });
    expect(listed.prompts[0]).toEqual({ weekStart: '2026-11-16', amount: 30, transferred: true });
  });

  it('achieves it immediately when the price is at or below what it earned', async () => {
    const { user, reward } = await threeWeeksOf30();
    await mark(user.id, reward.id, '2026-11-30', '2026-12-07');

    await give(user.id, reward.id, 80);

    expect(await active(user.id, '2026-12-07')).toEqual([]);
    const [item] = await history(user.id, '2026-12-07');
    expect(item).toMatchObject({ kind: 'priced', status: 'achieved', pot: 80 });
    expect(item.prompts.find((p) => p.weekStart === '2026-11-30')).toMatchObject({ amount: 30, transferred: true });
  });

  it('counts marked prompts first toward the cap', async () => {
    const { user, reward } = await threeWeeksOf30();
    await mark(user.id, reward.id, '2026-11-30', '2026-12-07');

    await give(user.id, reward.id, 80);

    const [item] = await history(user.id, '2026-12-07');
    const pending = item.prompts.filter((p) => !p.transferred).reduce((s, p) => s + p.amount, 0);
    expect(item.pot).toBe(80);
    expect(pending).toBe(50);
  });

  it('accepts a price below what was already marked', async () => {
    const { user, reward } = await threeWeeksOf30();
    for (const w of ['2026-11-16', '2026-11-23']) await mark(user.id, reward.id, w, '2026-12-07');

    const res = await give(user.id, reward.id, 40);

    expect(res.status).toBe(200);
    const [item] = await history(user.id, '2026-12-07');
    expect(item).toMatchObject({ status: 'achieved', pot: 40 });
    expect(item.prompts.filter((p) => !p.transferred)).toEqual([]);
  });
});

describe('Switch a Priced Reward to a Continuous Reward (US-007)', () => {
  async function priced() {
    const { user, running } = await setup();
    const reward = (
      await request(app).post('/api/rewards').send({
        userId: user.id,
        habitDefinitionId: running.id,
        name: 'Trainers',
        price: 120,
        tariff: 3,
        startDate: '2026-11-16',
      })
    ).body as Reward;
    await logDays(user.id, running.id, [...WEEK_A, ...WEEK_B]);
    return { user, running, reward };
  }
  const switchTo = (userId: number, id: number, today: string, tariff = 3) =>
    request(app).post(`/api/rewards/${id}/switch-to-continuous`).send({ userId, today, tariff });

  it('abandons the Priced Reward and starts a Continuous Reward from today', async () => {
    const { user, reward } = await priced();

    const res = await switchTo(user.id, reward.id, '2026-12-02');

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ kind: 'continuous', tariff: 3, startDate: '2026-12-02', status: 'active' });
    expect(res.body.id).not.toBe(reward.id);
    const [old] = await history(user.id, '2026-12-02');
    expect(old).toMatchObject({ id: reward.id, kind: 'priced', status: 'abandoned', pot: 27, name: 'Trainers' });
    expect(old.prompts.filter((p) => !p.transferred).map((p) => p.amount)).toEqual([15, 12]);
    const [fresh] = await active(user.id, '2026-12-02');
    expect(fresh).toMatchObject({ kind: 'continuous', pot: 0, lastWeekEarned: 0 });
  });

  it('counts the current week for neither Reward', async () => {
    const { user, running, reward } = await priced();
    await logDays(user.id, running.id, ['2026-11-30', '2026-12-01']);
    const switched = await switchTo(user.id, reward.id, '2026-12-02');
    await logDays(user.id, running.id, ['2026-12-02', '2026-12-03', '2026-12-04']);

    const [old] = await history(user.id, '2026-12-07');
    expect(old.prompts.map((p) => p.weekStart)).not.toContain('2026-11-30');
    const [fresh] = await active(user.id, '2026-12-07');
    // First-week minimum for a Wednesday start is 3; Wed–Fri = 3 Complete Days.
    expect(fresh.id).toBe(switched.body.id);
    expect(fresh.prompts).toEqual([{ weekStart: '2026-11-30', amount: 9, transferred: false }]);
  });

  it('closes a Reward that already reached its price as achieved, and still starts the new one', async () => {
    const { user, running } = await setup();
    const cheap = (
      await request(app).post('/api/rewards').send({
        userId: user.id, habitDefinitionId: running.id, name: 'Cheap', price: 10, tariff: 3, startDate: '2026-11-16',
      })
    ).body as Reward;
    await logDays(user.id, running.id, WEEK_A);

    const res = await switchTo(user.id, cheap.id, '2026-11-24');

    expect(res.status).toBe(201);
    expect((await history(user.id, '2026-11-24'))[0]).toMatchObject({ status: 'achieved', pot: 10 });
  });

  it('refuses a Continuous Reward, a non-owner, and a missing Reward', async () => {
    const { user, running } = await setup();
    const cont = await createContinuous(user.id, running.id);
    const bob = (await request(app).post('/api/users').send({ name: 'Bob' })).body as User;

    expect((await switchTo(user.id, cont.id, '2026-11-18')).status).toBe(400);
    expect((await switchTo(bob.id, cont.id, '2026-11-18')).status).toBe(403);
    expect((await switchTo(user.id, 99999, '2026-11-18')).status).toBe(404);
  });

  it('rejects a Tariff of 0 and keeps the Priced Reward active', async () => {
    const { user, reward } = await priced();

    const res = await switchTo(user.id, reward.id, '2026-12-02', 0);

    expect(res.status).toBe(400);
    expect((await active(user.id, '2026-12-02'))[0]).toMatchObject({ id: reward.id, kind: 'priced' });
  });
});

describe('marked prompts count first for Priced Rewards (ADR 0006)', () => {
  it('stops asking for more than the price when weeks were marked out of order', async () => {
    const { user, running } = await setup();
    const reward = (
      await request(app).post('/api/rewards').send({
        userId: user.id, habitDefinitionId: running.id, name: 'Trainers', price: 40, tariff: 3, startDate: '2026-11-16',
      })
    ).body as Reward;
    await logDays(user.id, running.id, [...WEEK_A, ...WEEK_B]);
    // Prompts: A=15, B=12 (cap not reached). Mark B first.
    await mark(user.id, reward.id, '2026-11-23', '2026-11-30');

    const [listed] = await active(user.id, '2026-11-30');
    expect(listed.prompts).toEqual([
      { weekStart: '2026-11-16', amount: 15, transferred: false },
      { weekStart: '2026-11-23', amount: 12, transferred: true },
    ]);
  });
});
