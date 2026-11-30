import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import type { HabitDefinition, User } from '@habitsapp/shared';

const app = createApp();

// 2026-11-16 is a Monday. Week A = Nov 16–22, week B = Nov 23–29.
async function setup() {
  const user = (await request(app).post('/api/users').send({ name: 'Alice' })).body as User;
  const running = (
    await request(app).post('/api/habit-definitions').send({ userId: user.id, name: 'Running', type: 'workout' })
  ).body as HabitDefinition;
  return { user, running };
}

function logOnTime(userId: number, habitId: number, date: string) {
  return request(app)
    .post('/api/entries')
    .send({ userId, habitDefinitionId: habitId, date, recordedOn: date, data: { duration: 30 } });
}

function createReward(userId: number, habitId: number, startDate = '2026-11-02') {
  return request(app)
    .post('/api/rewards')
    .send({ userId, habitDefinitionId: habitId, name: 'Shoes', price: 100, tariff: 2, startDate });
}

const pause = (id: number, userId: number, today: string) =>
  request(app).post(`/api/habit-definitions/${id}/pause`).send({ userId, today });
const resume = (id: number, userId: number, today: string) =>
  request(app).post(`/api/habit-definitions/${id}/resume`).send({ userId, today });

const activeRewards = async (userId: number, today: string) =>
  (await request(app).get('/api/rewards').query({ userId, today })).body;

describe('A Reward whose habit is paused', () => {
  it('lets a habit with an active Reward be paused, and the Reward stays active', async () => {
    const { user, running } = await setup();
    const reward = await createReward(user.id, running.id);

    expect((await pause(running.id, user.id, '2026-11-19')).status).toBe(200);
    expect(await activeRewards(user.id, '2026-11-21')).toMatchObject([{ id: reward.body.id, status: 'active' }]);
  });

  it('settles a week with Paused Days on the shrunken minimum, earning every Complete Day', async () => {
    const { user, running } = await setup();
    await createReward(user.id, running.id);
    for (const d of ['16', '17', '18']) await logOnTime(user.id, running.id, `2026-11-${d}`);
    await pause(running.id, user.id, '2026-11-19');
    await resume(running.id, user.id, '2026-11-23');

    const [reward] = await activeRewards(user.id, '2026-11-23');

    expect(reward.pot).toBe(6);
    expect(reward.prompts).toEqual([{ weekStart: '2026-11-16', amount: 6, transferred: false }]);
  });

  it('never counts an Entry backfilled on a Paused Day', async () => {
    const { user, running } = await setup();
    await createReward(user.id, running.id);
    await logOnTime(user.id, running.id, '2026-11-16');
    await pause(running.id, user.id, '2026-11-17');
    await resume(running.id, user.id, '2026-11-20');
    for (const d of ['20', '21']) await logOnTime(user.id, running.id, `2026-11-${d}`);
    const backfill = await request(app)
      .post('/api/entries')
      .send({ userId: user.id, habitDefinitionId: running.id, date: '2026-11-18', recordedOn: '2026-11-18', data: { duration: 30 } });

    const [reward] = await activeRewards(user.id, '2026-11-23');

    expect(backfill.status).toBe(201);
    // Counted days Mon, Fri, Sat, Sun → minimum 2; Mon, Fri and Sat are complete,
    // Wednesday is not (counting it would make 4 days and earn 8).
    expect(reward.pot).toBe(6);
  });

  it('leaves last week intact when paused on Monday before it settles', async () => {
    const { user, running } = await setup();
    await createReward(user.id, running.id);
    for (const d of ['16', '18', '20', '22']) await logOnTime(user.id, running.id, `2026-11-${d}`);
    await pause(running.id, user.id, '2026-11-23');

    const [reward] = await activeRewards(user.id, '2026-11-23');

    expect(reward.pot).toBe(8);
  });

  it('exposes the pause history so the client can run the same settlement offline', async () => {
    const { user, running } = await setup();
    await createReward(user.id, running.id);
    await pause(running.id, user.id, '2026-11-10');
    await resume(running.id, user.id, '2026-11-12');
    await pause(running.id, user.id, '2026-11-19');

    const [reward] = await activeRewards(user.id, '2026-11-21');

    expect(reward.pauses).toEqual([
      { pausedOn: '2026-11-10', resumedOn: '2026-11-12' },
      { pausedOn: '2026-11-19', resumedOn: null },
    ]);
  });

  it('never drops the Pot below what was already marked as transferred', async () => {
    const { user, running } = await setup();
    await createReward(user.id, running.id);
    // Entries on Mon–Thu of week A; marked on Monday of week B.
    for (const d of ['16', '17', '18', '19']) await logOnTime(user.id, running.id, `2026-11-${d}`);
    await request(app)
      .post(`/api/rewards/${(await activeRewards(user.id, '2026-11-23'))[0].id}/transfers`)
      .send({ userId: user.id, weekStart: '2026-11-16', today: '2026-11-23' });
    // A pause that later covers Tuesday to Sunday (a clock-skewed device, say)
    // would derive less than what was moved.
    await pause(running.id, user.id, '2026-11-17');

    const [reward] = await activeRewards(user.id, '2026-11-24');

    expect(reward.pot).toBe(8);
  });

  it('applies the Paused Days when the Reward is abandoned', async () => {
    const { user, running } = await setup();
    const created = await createReward(user.id, running.id);
    for (const d of ['16', '17', '18']) await logOnTime(user.id, running.id, `2026-11-${d}`);
    await pause(running.id, user.id, '2026-11-19');

    await request(app)
      .post(`/api/rewards/${created.body.id}/abandon`)
      .send({ userId: user.id, today: '2026-11-24' });

    const history = await request(app).get('/api/rewards/history').query({ userId: user.id });
    expect(history.body).toMatchObject([{ id: created.body.id, status: 'abandoned', pot: 6 }]);
  });
});

describe('Creating a Reward on a Paused Habit', () => {
  it('is refused with 409', async () => {
    const { user, running } = await setup();
    await pause(running.id, user.id, '2026-11-19');

    expect((await createReward(user.id, running.id, '2026-11-19')).status).toBe(409);
  });

  it('is accepted again once the habit is resumed', async () => {
    const { user, running } = await setup();
    await pause(running.id, user.id, '2026-11-19');
    await resume(running.id, user.id, '2026-11-20');

    expect((await createReward(user.id, running.id, '2026-11-20')).status).toBe(201);
  });

  it('still lets an existing Reward be edited, marked and abandoned while paused', async () => {
    const { user, running } = await setup();
    const created = await createReward(user.id, running.id);
    for (const d of ['16', '17', '18', '19']) await logOnTime(user.id, running.id, `2026-11-${d}`);
    await pause(running.id, user.id, '2026-11-23');

    const edit = await request(app)
      .put(`/api/rewards/${created.body.id}`)
      .send({ userId: user.id, today: '2026-11-23', tariff: 3 });
    const mark = await request(app)
      .post(`/api/rewards/${created.body.id}/transfers`)
      .send({ userId: user.id, weekStart: '2026-11-16', today: '2026-11-23' });
    const abandon = await request(app)
      .post(`/api/rewards/${created.body.id}/abandon`)
      .send({ userId: user.id, today: '2026-11-23' });

    expect([edit.status, mark.status, abandon.status]).toEqual([200, 201, 200]);
  });
});
