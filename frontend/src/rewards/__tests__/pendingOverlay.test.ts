import { describe, it, expect } from 'vitest';
import type { ActiveContinuousReward, ActivePricedReward, ActiveReward } from '@habitsapp/shared';
import type { PendingEntryOp, PendingEntryRecord } from '@/entries/offlineStore';
import { overlayPendingPot, totalToMove, totalTransferred } from '../pendingOverlay';

// 2026-11-16 is a Monday. The week 16–22 settles on Monday 2026-11-23.
const TODAY = '2026-11-23';

function reward(overrides: Partial<ActivePricedReward> = {}): ActiveReward {
  return {
    id: 1,
    userId: 1,
    habitDefinitionId: 10,
    kind: 'priced',
    name: 'New trainers',
    price: 120,
    tariff: 3,
    status: 'active',
    startDate: '2026-11-16',
    pot: 0,
    earningDates: [],
    previousTariffs: [],
    pauses: [],
    prompts: [],
    createdAt: '',
    ...overrides,
  };
}

function pendingCreate(overrides: Partial<PendingEntryRecord> = {}): PendingEntryRecord {
  const date = overrides.date ?? '2026-11-19';
  return {
    localId: -1,
    userId: 1,
    habitDefinitionId: 10,
    type: 'workout',
    date,
    data: { duration: 30 },
    createdAt: '',
    recordedOn: date,
    ...overrides,
  };
}

function pendingDelete(overrides: Partial<Extract<PendingEntryOp, { kind: 'delete' }>> = {}) {
  return {
    kind: 'delete',
    entryId: 50,
    userId: 1,
    habitDefinitionId: 10,
    type: 'workout',
    date: '2026-11-19',
    data: { duration: 30 },
    ...overrides,
  } as PendingEntryOp;
}

describe('overlayPendingPot', () => {
  it('returns the server Pot untouched when nothing is pending', () => {
    const r = reward({ pot: 12, earningDates: ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19'] });

    expect(overlayPendingPot(r, [], [], TODAY)).toMatchObject({ pot: 12, pending: false });
  });

  it('counts a queued create that completes an Earning Week, marked as pending', () => {
    const r = reward({ pot: 0, earningDates: ['2026-11-16', '2026-11-17', '2026-11-18'] });

    const result = overlayPendingPot(r, [pendingCreate({ date: '2026-11-19' })], [], TODAY);

    expect(result).toMatchObject({ pot: 12, pending: true });
  });

  it('removes a queued deletion from the Pot', () => {
    const r = reward({ pot: 12, earningDates: ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19'] });

    const result = overlayPendingPot(r, [], [pendingDelete({ date: '2026-11-19' })], TODAY);

    expect(result).toMatchObject({ pot: 0, pending: true });
  });

  it('keeps a day complete when a deleted Entry shared it with another', () => {
    const r = reward({
      pot: 12,
      earningDates: ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-19'],
    });

    const result = overlayPendingPot(r, [], [pendingDelete({ date: '2026-11-19' })], TODAY);

    expect(result).toMatchObject({ pot: 12, pending: true });
  });

  it('does not let a queued create recorded outside the Accrual Window earn', () => {
    const r = reward({ earningDates: ['2026-11-16', '2026-11-17', '2026-11-18'] });
    const late = pendingCreate({ date: '2026-11-19', recordedOn: '2026-11-22' });

    expect(overlayPendingPot(r, [late], [], TODAY)).toMatchObject({ pot: 0, pending: true });
  });

  it('ignores a queued create dated before the Reward started', () => {
    const r = reward({ earningDates: [] });
    const early = pendingCreate({ date: '2026-11-10' });

    expect(overlayPendingPot(r, [early], [], TODAY)).toMatchObject({ pot: 0, pending: true });
  });

  it('does not reduce the Pot for a deleted Entry that never earned', () => {
    const r = reward({ pot: 12, earningDates: ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19'] });

    // 2026-11-20 is not an earning date (it was recorded late), so deleting it changes nothing.
    const result = overlayPendingPot(r, [], [pendingDelete({ date: '2026-11-20' })], TODAY);

    expect(result.pot).toBe(12);
  });

  it('ignores pending changes that belong to another habit', () => {
    const r = reward({ pot: 0, earningDates: ['2026-11-16'] });

    const result = overlayPendingPot(r, [pendingCreate({ habitDefinitionId: 99 })], [], TODAY);

    expect(result).toMatchObject({ pot: 0, pending: false });
  });

  it('settles each week at the Tariff it had', () => {
    const r = reward({
      tariff: 5,
      previousTariffs: [{ until: '2026-11-23', tariff: 3 }],
      pot: 0,
      earningDates: ['2026-11-16', '2026-11-17', '2026-11-18'],
    });

    expect(overlayPendingPot(r, [pendingCreate({ date: '2026-11-19' })], [], TODAY).pot).toBe(12);
  });

  it('caps the Pot at the price', () => {
    const r = reward({ price: 10, earningDates: ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19'] });

    expect(overlayPendingPot(r, [pendingCreate({ date: '2026-11-20' })], [], TODAY).pot).toBe(10);
  });

  it('does not include a week before it has settled on Monday', () => {
    const r = reward({ earningDates: ['2026-11-16', '2026-11-17', '2026-11-18'] });

    const result = overlayPendingPot(r, [pendingCreate({ date: '2026-11-19' })], [], '2026-11-22');

    expect(result).toMatchObject({ pot: 0, pending: true });
  });

  it('flags a queued edit as pending without guessing its effect', () => {
    const r = reward({ pot: 12, earningDates: ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19'] });
    const edit = {
      kind: 'update',
      entryId: 50,
      userId: 1,
      habitDefinitionId: 10,
      type: 'workout',
      date: '2026-11-20',
      data: { duration: 45 },
    } as PendingEntryOp;

    expect(overlayPendingPot(r, [], [edit], TODAY)).toMatchObject({ pot: 12, pending: true });
  });

  describe('weekly transfer prompts', () => {
    it('returns the server prompts untouched when nothing is pending', () => {
      const prompts = [{ weekStart: '2026-11-16', amount: 15, transferred: false }];
      const r = reward({ prompts });

      expect(overlayPendingPot(r, [], [], TODAY).prompts).toEqual(prompts);
    });

    it('adds a prompt for a week a queued create turns into an Earning Week', () => {
      const r = reward({ earningDates: ['2026-11-16', '2026-11-17', '2026-11-18'], prompts: [] });

      const result = overlayPendingPot(r, [pendingCreate({ date: '2026-11-19' })], [], TODAY);

      expect(result.prompts).toEqual([{ weekStart: '2026-11-16', amount: 12, transferred: false }]);
    });

    it('removes the prompt of a week a queued deletion pushes below the minimum', () => {
      const r = reward({
        pot: 12,
        earningDates: ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19'],
        prompts: [{ weekStart: '2026-11-16', amount: 12, transferred: false }],
      });

      const result = overlayPendingPot(r, [], [pendingDelete({ date: '2026-11-19' })], TODAY);

      expect(result.prompts).toEqual([]);
    });

    it('caps the optimistic prompt at the price', () => {
      const r = reward({ price: 10, earningDates: ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19'] });

      const result = overlayPendingPot(r, [pendingCreate({ date: '2026-11-20' })], [], TODAY);

      expect(result.prompts).toEqual([{ weekStart: '2026-11-16', amount: 10, transferred: false }]);
    });
  });

  describe('transfers already marked', () => {
    it('keeps a marked week as recorded when a queued deletion would lower it', () => {
      const r = reward({
        pot: 12,
        earningDates: ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19'],
        prompts: [{ weekStart: '2026-11-16', amount: 12, transferred: true }],
      });

      const result = overlayPendingPot(r, [], [pendingDelete({ date: '2026-11-19' })], TODAY);

      expect(result.prompts).toEqual([{ weekStart: '2026-11-16', amount: 12, transferred: true }]);
    });

    it('leaves a marked week marked while recomputing the unmarked ones', () => {
      const r = reward({
        earningDates: ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-23', '2026-11-24', '2026-11-25'],
        prompts: [{ weekStart: '2026-11-16', amount: 12, transferred: true }],
      });

      const result = overlayPendingPot(r, [pendingCreate({ date: '2026-11-26' })], [], '2026-11-30');

      expect(result.prompts).toEqual([
        { weekStart: '2026-11-16', amount: 12, transferred: true },
        { weekStart: '2026-11-23', amount: 12, transferred: false },
      ]);
    });
  });
});

describe('the transferred floor', () => {
  it('never lets the optimistic Pot drop below what was already transferred', () => {
    // Week A has 5 earning days and 15 of it is marked as moved. Two queued
    // deletions would take the week below the minimum, but 15 has really left.
    const r = reward({
      pot: 15,
      earningDates: ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20'],
      prompts: [{ weekStart: '2026-11-16', amount: 15, transferred: true }],
    });

    const result = overlayPendingPot(
      r,
      [],
      [pendingDelete({ entryId: 1, date: '2026-11-16' }), pendingDelete({ entryId: 2, date: '2026-11-17' })],
      TODAY,
    );

    expect(result.pot).toBe(15);
    expect(result.prompts).toEqual([{ weekStart: '2026-11-16', amount: 15, transferred: true }]);
  });
});

describe('totals', () => {
  const prompts = [
    { weekStart: '2026-11-09', amount: 15, transferred: true },
    { weekStart: '2026-11-16', amount: 12, transferred: false },
    { weekStart: '2026-11-23', amount: 5, transferred: false },
  ];

  it('pending to move adds up only the unmarked prompts', () => {
    expect(totalToMove(prompts)).toBe(17);
  });

  it('transferred adds up only the marked prompts', () => {
    expect(totalTransferred(prompts)).toBe(15);
  });
});

describe('overlayPendingPot for a Continuous Reward', () => {
  // The week 16–22 settled on 2026-11-23.
  const continuous = (overrides: Partial<ActiveContinuousReward> = {}): ActiveContinuousReward => ({
    id: 2,
    userId: 1,
    habitDefinitionId: 10,
    kind: 'continuous',
    tariff: 3,
    status: 'active',
    startDate: '2026-11-16',
    pot: 0,
    lastWeekEarned: 0,
    earningDates: [],
    previousTariffs: [],
    pauses: [],
    prompts: [],
    createdAt: '',
    ...overrides,
  });

  it('recomputes last week and its prompt when a queued Entry tips it over the minimum', () => {
    const r = continuous({ earningDates: ['2026-11-16', '2026-11-17', '2026-11-18'] });

    const result = overlayPendingPot(r, [pendingCreate({ date: '2026-11-19' })], [], TODAY);

    expect(result).toMatchObject({ pending: true, pot: 12, lastWeekEarned: 12 });
    expect(result.prompts).toEqual([{ weekStart: '2026-11-16', amount: 12, transferred: false }]);
  });

  it('lowers the estimate and drops the unmarked prompt on a queued deletion', () => {
    const r = continuous({
      pot: 12,
      lastWeekEarned: 12,
      earningDates: ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19'],
      prompts: [{ weekStart: '2026-11-16', amount: 12, transferred: false }],
    });

    const result = overlayPendingPot(r, [], [pendingDelete({ date: '2026-11-19' })], TODAY);

    expect(result).toMatchObject({ pending: true, pot: 0, lastWeekEarned: 0, prompts: [] });
  });

  it('never caps the figure', () => {
    const r = continuous({ tariff: 500, earningDates: ['2026-11-16', '2026-11-17', '2026-11-18'] });

    expect(overlayPendingPot(r, [pendingCreate({ date: '2026-11-19' })], [], TODAY).pot).toBe(2000);
  });

  it('keeps a marked prompt as recorded', () => {
    const r = continuous({
      pot: 15,
      lastWeekEarned: 15,
      earningDates: ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20'],
      prompts: [{ weekStart: '2026-11-16', amount: 15, transferred: true }],
    });

    const result = overlayPendingPot(r, [], [pendingDelete({ date: '2026-11-19' }), pendingDelete({ date: '2026-11-20' })], TODAY);

    expect(result.prompts).toEqual([{ weekStart: '2026-11-16', amount: 15, transferred: true }]);
    expect(result.pot).toBe(15);
  });

  it('reports no last-week figure for a Priced Reward', () => {
    expect(overlayPendingPot(reward(), [], [], TODAY).lastWeekEarned).toBeUndefined();
  });
});

describe('overlayPendingPot for a Routine Reward', () => {
  // The Routine needs habits 10 and 11. Week 16–22 settles on 2026-11-23 and the
  // Routine was complete on 16, 17 and 18, so one more complete day reaches 4.
  const MEMBERS = [10, 11];
  const routineReward = (overrides: Partial<ActivePricedReward> = {}) =>
    reward({
      habitDefinitionId: null,
      routineId: 5,
      routine: { id: 5, name: 'Morning', habitDefinitionIds: MEMBERS, previousMembers: [] },
      earningDates: ['2026-11-16', '2026-11-17', '2026-11-18'],
      habitEarningDates: {
        10: ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19'],
        11: ['2026-11-16', '2026-11-17', '2026-11-18'],
      },
      ...overrides,
    });

  it('leaves the server figures alone when nothing is queued for a member', () => {
    const result = overlayPendingPot(routineReward({ pot: 9 }), [pendingCreate({ habitDefinitionId: 99 })], [], TODAY);

    expect(result).toMatchObject({ pot: 9, pending: false });
  });

  it('turns a day into a Routine Complete Day when the last missing habit is queued', () => {
    const result = overlayPendingPot(
      routineReward(),
      [pendingCreate({ habitDefinitionId: 11, date: '2026-11-19' })],
      [],
      TODAY,
    );

    expect(result.pending).toBe(true);
    expect(result.earningDates).toEqual(['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19']);
    expect(result.pot).toBe(12); // 4 complete days x tariff 3
  });

  it('does not count a day while another member is still missing', () => {
    const result = overlayPendingPot(
      routineReward({ habitEarningDates: { 10: ['2026-11-16'], 11: [] }, earningDates: [] }),
      [pendingCreate({ habitDefinitionId: 10, date: '2026-11-17' })],
      [],
      TODAY,
    );

    expect(result.earningDates).toEqual([]);
    expect(result.pot).toBe(0);
  });

  it("removes a day when a member's only Entry for it has a queued deletion", () => {
    const op: PendingEntryOp = {
      kind: 'delete',
      entryId: 50,
      userId: 1,
      habitDefinitionId: 11,
      type: 'workout',
      date: '2026-11-18',
      data: { duration: 30 },
    };

    const result = overlayPendingPot(routineReward(), [], [op], TODAY);

    expect(result.pending).toBe(true);
    expect(result.earningDates).toEqual(['2026-11-16', '2026-11-17']);
  });

  it('judges earlier weeks with the members they settled with', () => {
    // Before 2026-11-23 the Routine only needed habit 10: its Entries alone make days complete.
    const result = overlayPendingPot(
      routineReward({
        routine: {
          id: 5,
          name: 'Morning',
          habitDefinitionIds: [10, 11, 12],
          previousMembers: [{ until: '2026-11-23', habitIds: [10] }],
        },
        habitEarningDates: { 10: ['2026-11-16'], 11: [], 12: [] },
        earningDates: ['2026-11-16'],
      }),
      [pendingCreate({ habitDefinitionId: 10, date: '2026-11-17' })],
      [],
      TODAY,
    );

    expect(result.earningDates).toEqual(['2026-11-16', '2026-11-17']);
  });

  it('exposes the per-habit dates so a card can tell which habits are missing today', () => {
    const result = overlayPendingPot(
      routineReward(),
      [pendingCreate({ habitDefinitionId: 11, date: '2026-11-19' })],
      [],
      TODAY,
    );

    expect(result.habitEarningDates?.[11]).toContain('2026-11-19');
  });
});

describe('overlayPendingPot with Paused Days', () => {
  it('applies the pause history: a queued deletion is judged on the shrunken minimum', () => {
    // Paused Thursday 19 to Sunday 22. Server: Mon–Wed complete, 3 × 3 = 9.
    const r = reward({
      pot: 9,
      earningDates: ['2026-11-16', '2026-11-17', '2026-11-18'],
      pauses: [{ pausedOn: '2026-11-19', resumedOn: TODAY }],
    });

    const overlaid = overlayPendingPot(r, [], [pendingDelete({ date: '2026-11-18' })], TODAY);

    // Two Complete Days still reach the minimum of round(4/7 × 3) = 2.
    expect(overlaid.pot).toBe(6);
  });

  it('never counts a queued create dated on a Paused Day', () => {
    const r = reward({
      pot: 9,
      earningDates: ['2026-11-16', '2026-11-17', '2026-11-18'],
      pauses: [{ pausedOn: '2026-11-19', resumedOn: TODAY }],
    });

    const overlaid = overlayPendingPot(
      r,
      [pendingCreate({ date: '2026-11-20', recordedOn: '2026-11-20' })],
      [],
      TODAY,
    );

    expect(overlaid.pot).toBe(9);
  });
});
