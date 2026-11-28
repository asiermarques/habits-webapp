import { describe, it, expect } from 'vitest';
import type { RoutineToday } from '@habitsapp/shared';
import type { PendingEntryOp, PendingEntryRecord } from '@/entries/offlineStore';
import { overlayRoutineToday } from '../pendingOverlay';

const TODAY = '2026-11-28';

const morning: RoutineToday = {
  routineId: 1,
  name: 'Morning',
  complete: false,
  done: [1, 2],
  missing: [3],
  counts: { 1: 1, 2: 1, 3: 0 },
};

function create(habitDefinitionId: number, date = TODAY): PendingEntryRecord {
  return {
    localId: -habitDefinitionId,
    userId: 1,
    habitDefinitionId,
    type: 'custom',
    date,
    data: {},
    createdAt: '',
  };
}

function del(habitDefinitionId: number, date = TODAY): PendingEntryOp {
  return { kind: 'delete', entryId: 50, userId: 1, habitDefinitionId, type: 'custom', date, data: {} };
}

describe('overlayRoutineToday', () => {
  it('leaves the server figure alone when nothing is queued', () => {
    expect(overlayRoutineToday(morning, [], [], TODAY)).toEqual({ ...morning, pending: false });
  });

  it('completes the Routine with a queued Entry for the last missing habit', () => {
    const result = overlayRoutineToday(morning, [create(3)], [], TODAY);

    expect(result).toMatchObject({ complete: true, done: [1, 2, 3], missing: [], pending: true });
  });

  it('ignores queued Entries dated another day or for habits outside the Routine', () => {
    const result = overlayRoutineToday(morning, [create(3, '2026-11-27'), create(9)], [], TODAY);

    expect(result).toMatchObject({ complete: false, missing: [3] });
  });

  it("makes a habit missing again when its only Entry today has a queued deletion", () => {
    const result = overlayRoutineToday(morning, [], [del(2)], TODAY);

    expect(result).toMatchObject({ complete: false, done: [1], missing: [3, 2] });
  });

  it('keeps a habit done when a second Entry today remains after a queued deletion', () => {
    const twice = { ...morning, counts: { 1: 1, 2: 2, 3: 0 } };

    const result = overlayRoutineToday(twice, [], [del(2)], TODAY);

    expect(result.done).toEqual([1, 2]);
  });
});
