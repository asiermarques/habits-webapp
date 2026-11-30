import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import type { BackupBundle, HabitDefinition, ImportResult, User } from '@habitsapp/shared';

const app = createApp();

async function createUser(name: string): Promise<User> {
  const res = await request(app).post('/api/users').send({ name });
  return res.body as User;
}

async function createHabit(
  userId: number,
  body: { name: string; type: 'workout' | 'writing' | 'custom'; positive?: boolean },
): Promise<HabitDefinition> {
  const res = await request(app).post('/api/habit-definitions').send({ userId, ...body });
  return res.body as HabitDefinition;
}

function logEntry(habitDefinitionId: number, userId: number, date: string, data: object) {
  return request(app).post('/api/entries').send({ habitDefinitionId, userId, date, data });
}

async function getBackup(userId: number): Promise<BackupBundle> {
  const res = await request(app).get('/api/backup').query({ userId: String(userId) });
  expect(res.status).toBe(200);
  return res.body as BackupBundle;
}

function importBundle(userId: number, bundle: Partial<BackupBundle>) {
  return request(app)
    .post('/api/backup/import')
    .send({ version: 1, habitDefinitions: [], entries: [], ...bundle, userId });
}

describe('backup export', () => {
  it('exports the active user definitions and entries as a versioned bundle', async () => {
    const user = await createUser('Exporter');
    const run = await createHabit(user.id, { name: 'Run', type: 'workout' });
    await logEntry(run.id, user.id, '2026-05-20', { duration: 30, distance: 5 });

    const bundle = await getBackup(user.id);

    expect(bundle.version).toBe(1);
    expect(bundle.habitDefinitions).toContainEqual(
      expect.objectContaining({ name: 'Run', type: 'workout', positive: true }),
    );
    expect(bundle.entries).toContainEqual(
      expect.objectContaining({ habitName: 'Run', date: '2026-05-20', data: { duration: 30, distance: 5 } }),
    );
  });
});

describe('backup import (merge, skip duplicates)', () => {
  it('round-trips into a fresh user, preserving colors and entry data', async () => {
    const src = await createUser('Source');
    const run = await createHabit(src.id, { name: 'Marathon training', type: 'workout' });
    await logEntry(run.id, src.id, '2026-05-21', { duration: 45, distance: 8, notes: 'long run' });
    const srcBundle = await getBackup(src.id);

    const dest = await createUser('Dest'); // seeded with the 8 defaults
    const res = await importBundle(dest.id, srcBundle);
    expect(res.status).toBe(200);
    const result = res.body as ImportResult;

    // The 8 seeded defaults exist by name in dest → skipped; only the custom one is new.
    expect(result.habitsCreated).toBe(1);
    expect(result.habitsSkipped).toBe(srcBundle.habitDefinitions.length - 1);
    expect(result.entriesCreated).toBe(srcBundle.entries.length);

    const destBundle = await getBackup(dest.id);
    const imported = destBundle.habitDefinitions.find((d) => d.name === 'Marathon training');
    expect(imported).toEqual(
      srcBundle.habitDefinitions.find((d) => d.name === 'Marathon training'),
    );
    expect(destBundle.entries).toContainEqual(
      expect.objectContaining({
        habitName: 'Marathon training',
        date: '2026-05-21',
        data: { duration: 45, distance: 8, notes: 'long run' },
      }),
    );
  });

  it('is idempotent — re-importing the same bundle skips everything', async () => {
    const user = await createUser('Idempotent');
    const habit = await createHabit(user.id, { name: 'Pushups', type: 'custom', positive: true });
    await logEntry(habit.id, user.id, '2026-05-22', { number: 50 });
    const bundle = await getBackup(user.id);

    const res = await importBundle(user.id, bundle);
    const result = res.body as ImportResult;
    expect(result.habitsCreated).toBe(0);
    expect(result.entriesCreated).toBe(0);
    expect(result.entriesSkipped).toBe(bundle.entries.length);
  });

  it('rejects an entry referencing an unknown habit', async () => {
    const user = await createUser('BadRef');
    const res = await importBundle(user.id, {
      habitDefinitions: [{ name: 'Run', type: 'workout', positive: true, color: '#3b82f6' }],
      entries: [{ habitName: 'Ghost', date: '2026-05-20', data: { duration: 30 } }],
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/unknown habit/i);
  });

  it('rejects invalid entry data (non-positive workout duration)', async () => {
    const user = await createUser('BadData');
    const res = await importBundle(user.id, {
      habitDefinitions: [{ name: 'Run', type: 'workout', positive: true, color: '#3b82f6' }],
      entries: [{ habitName: 'Run', date: '2026-05-20', data: { duration: 0 } }],
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/duration/i);
  });

  it('keeps users isolated — importing into one user does not leak into another', async () => {
    const a = await createUser('IsoA');
    const b = await createUser('IsoB');
    await importBundle(a.id, {
      habitDefinitions: [{ name: 'Secret habit', type: 'custom', positive: true, color: '#10b981' }],
      entries: [{ habitName: 'Secret habit', date: '2026-05-20', data: { number: 1 } }],
    });

    const bBundle = await getBackup(b.id);
    expect(bBundle.habitDefinitions.some((d) => d.name === 'Secret habit')).toBe(false);
    expect(bBundle.entries.some((e) => e.habitName === 'Secret habit')).toBe(false);
  });
});

describe('Archived Habits in a backup', () => {
  const archive = (id: number) => request(app).post(`/api/habit-definitions/${id}/archive`);
  const listHabits = async (userId: number) =>
    (await request(app).get('/api/habit-definitions').query({ userId })).body as HabitDefinition[];

  // Archived "Running" and an active "Running", each with its own Entries.
  async function sourceWithDuplicateNames() {
    const src = await createUser('Source');
    const old = await createHabit(src.id, { name: 'Running', type: 'workout' });
    await logEntry(old.id, src.id, '2026-11-01', { duration: 20 });
    await logEntry(old.id, src.id, '2026-11-02', { duration: 25 });
    await archive(old.id);
    const current = await createHabit(src.id, { name: 'Running', type: 'workout' });
    await logEntry(current.id, src.id, '2026-11-03', { duration: 40 });
    return { src, old, current };
  }

  it('exports Archived Habits marked as archived, with their Entries', async () => {
    const { src } = await sourceWithDuplicateNames();

    const bundle = await getBackup(src.id);

    const defs = bundle.habitDefinitions.filter((d) => d.name === 'Running');
    expect(defs.map((d) => !!d.archived).sort()).toEqual([false, true]);
    expect(new Set(defs.map((d) => d.key)).size).toBe(2);
    expect(bundle.entries.filter((e) => e.habitName === 'Running')).toHaveLength(3);
  });

  it('round-trips into a fresh User: one active and one archived "Running", each with its own Entries', async () => {
    const { src } = await sourceWithDuplicateNames();
    const bundle = await getBackup(src.id);
    const dest = await createUser('Dest');

    const res = await importBundle(dest.id, bundle);
    expect(res.status).toBe(200);

    const running = (await listHabits(dest.id)).filter((h) => h.name === 'Running');
    const archived = running.filter((h) => h.archived);
    const active = running.filter((h) => !h.archived);
    expect(archived).toHaveLength(1);
    expect(active).toHaveLength(1);
    expect(archived[0].entryCount).toBe(2);
    expect(active[0].entryCount).toBe(1);
  });

  it('is safe to import twice: nothing is duplicated', async () => {
    const { src } = await sourceWithDuplicateNames();
    const bundle = await getBackup(src.id);
    const dest = await createUser('Dest');
    await importBundle(dest.id, bundle);
    const before = await listHabits(dest.id);

    const again = await importBundle(dest.id, bundle);

    expect(again.status).toBe(200);
    expect((again.body as ImportResult).entriesCreated).toBe(0);
    expect((again.body as ImportResult).habitsCreated).toBe(0);
    expect(await listHabits(dest.id)).toEqual(before);
  });

  it('does not match an active habit with an archived one of the same name', async () => {
    const { src } = await sourceWithDuplicateNames();
    const bundle = await getBackup(src.id);
    const dest = await createUser('Dest');
    const mine = await createHabit(dest.id, { name: 'Running', type: 'workout' });

    await importBundle(dest.id, bundle);

    const running = (await listHabits(dest.id)).filter((h) => h.name === 'Running');
    expect(running).toHaveLength(2); // the one I already had (active) + the imported archived one
    expect(running.find((h) => h.id === mine.id)!.archived).toBe(false);
    expect(running.filter((h) => h.archived)).toHaveLength(1);
  });

  it('still imports a bundle from before this change, as active habits', async () => {
    const dest = await createUser('Dest');

    const res = await importBundle(dest.id, {
      habitDefinitions: [{ name: 'Cycling', type: 'workout', positive: true, color: '#3b82f6' }],
      entries: [{ habitName: 'Cycling', date: '2026-11-05', data: { duration: 30 } }],
    });

    expect(res.status).toBe(200);
    const cycling = (await listHabits(dest.id)).find((h) => h.name === 'Cycling')!;
    expect(cycling).toMatchObject({ archived: false, entryCount: 1 });
  });

  it('rejects an Archived Habit with no Entries in the bundle', async () => {
    const dest = await createUser('Dest');

    const res = await importBundle(dest.id, {
      habitDefinitions: [
        { name: 'Ghost', type: 'custom', positive: true, color: '#3b82f6', archived: true, key: 'k1' },
      ],
    });

    expect(res.status).toBe(400);
  });

  it('rejects entries pointing at an unknown habit key', async () => {
    const dest = await createUser('Dest');

    const res = await importBundle(dest.id, {
      habitDefinitions: [{ name: 'Run', type: 'workout', positive: true, color: '#3b82f6', key: 'k1' }],
      entries: [{ habitName: 'Run', habitKey: 'nope', date: '2026-11-05', data: { duration: 30 } }],
    });

    expect(res.status).toBe(400);
  });
});

describe('backup and Paused Habits', () => {
  const pause = (id: number, userId: number) =>
    request(app).post(`/api/habit-definitions/${id}/pause`).send({ userId, today: '2026-11-19' });
  const listOf = async (userId: number) =>
    (await request(app).get('/api/habit-definitions').query({ userId })).body as HabitDefinition[];

  it('exports a Paused Habit marked as paused, and an unpaused one without the field', async () => {
    const user = await createUser('Source');
    const running = await createHabit(user.id, { name: 'Running', type: 'workout' });
    await createHabit(user.id, { name: 'Reading', type: 'custom' });
    await pause(running.id, user.id);

    const bundle = await getBackup(user.id);

    expect(bundle.habitDefinitions).toEqual([
      expect.objectContaining({ name: 'Running', paused: true }),
      expect.not.objectContaining({ paused: expect.anything() }),
    ]);
  });

  it('round-trips into an empty User: the habit is restored as paused, with its Entries', async () => {
    const src = await createUser('Source');
    const running = await createHabit(src.id, { name: 'Running', type: 'workout' });
    await logEntry(running.id, src.id, '2026-11-17', { duration: 30 });
    await pause(running.id, src.id);
    const bundle = await getBackup(src.id);

    const dest = await createUser('Dest');
    const res = await importBundle(dest.id, bundle);

    expect(res.body).toMatchObject({ habitsCreated: 1, entriesCreated: 1 });
    expect(await listOf(dest.id)).toMatchObject([{ name: 'Running', paused: true, entryCount: 1 }]);
  });

  it('never splits a match: an unpaused habit of the same name stays one, and unpaused', async () => {
    const dest = await createUser('Dest');
    await createHabit(dest.id, { name: 'Running', type: 'workout' });

    const res = await importBundle(dest.id, {
      habitDefinitions: [
        { key: 'h1', name: 'Running', type: 'workout', positive: true, color: '#3b82f6', paused: true },
      ],
    });

    expect(res.body).toMatchObject({ habitsCreated: 0, habitsSkipped: 1 });
    expect(await listOf(dest.id)).toMatchObject([{ name: 'Running', paused: false }]);
  });

  it('restores habits from a bundle without the field as unpaused', async () => {
    const dest = await createUser('Dest');

    await importBundle(dest.id, {
      habitDefinitions: [{ name: 'Running', type: 'workout', positive: true, color: '#3b82f6' }],
    });

    expect(await listOf(dest.id)).toMatchObject([{ name: 'Running', paused: false }]);
  });

  it('exports an Archived Habit archived during a pause as archived only', async () => {
    const user = await createUser('Source');
    const running = await createHabit(user.id, { name: 'Running', type: 'workout' });
    await logEntry(running.id, user.id, '2026-11-17', { duration: 30 });
    await pause(running.id, user.id);
    await request(app).post(`/api/habit-definitions/${running.id}/archive`);

    const bundle = await getBackup(user.id);

    expect(bundle.habitDefinitions).toEqual([
      expect.not.objectContaining({ paused: expect.anything() }),
    ]);
    expect(bundle.habitDefinitions[0]).toMatchObject({ archived: true });
  });
});
