import { describe, it, expect } from 'vitest';
import {
  computePot,
  currentWeek,
  firstWeekMinimum,
  flooredPot,
  isInAccrualWindow,
  lastWeekEarned,
  settleWeeks,
  transferPrompts,
  withTransfers,
  type PotEntry,
} from '@habitsapp/shared/pot';

// 2026-11-16 is a Monday. Week A = Nov 16–22, week B = Nov 23–29.
const MON_A = '2026-11-16';
const MON_B = '2026-11-23';
const MON_C = '2026-11-30';

// An Entry for `date`, recorded the same day (always inside the Accrual Window).
const onTime = (date: string): PotEntry => ({ date, recordedOn: date });

describe('firstWeekMinimum', () => {
  it.each([
    ['2026-11-16', 4], // Monday
    ['2026-11-17', 3], // Tuesday
    ['2026-11-18', 3], // Wednesday
    ['2026-11-19', 2], // Thursday
    ['2026-11-20', 2], // Friday
    ['2026-11-21', 1], // Saturday
    ['2026-11-22', 1], // Sunday
  ])('for a Reward started on %s the minimum is %i', (startDate, expected) => {
    expect(firstWeekMinimum(startDate)).toBe(expected);
  });
});

describe('isInAccrualWindow', () => {
  it('accepts an Entry recorded on its date or the following day', () => {
    expect(isInAccrualWindow({ date: '2026-11-17', recordedOn: '2026-11-17' })).toBe(true);
    expect(isInAccrualWindow({ date: '2026-11-17', recordedOn: '2026-11-18' })).toBe(true);
  });

  it('rejects an Entry recorded two or more days after its date', () => {
    expect(isInAccrualWindow({ date: '2026-11-17', recordedOn: '2026-11-19' })).toBe(false);
  });

  it('crosses a month boundary', () => {
    expect(isInAccrualWindow({ date: '2026-11-30', recordedOn: '2026-12-01' })).toBe(true);
  });
});

describe('computePot', () => {
  const reward = { startDate: MON_A, tariff: 3 };

  it('accrues tariff × complete days for an Earning Week once it has settled on Monday', () => {
    const entries = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20'].map(onTime);

    expect(computePot(reward, entries, MON_B)).toBe(15);
  });

  it('accrues nothing for a week below the minimum', () => {
    const entries = ['2026-11-16', '2026-11-17', '2026-11-18'].map(onTime);

    expect(computePot(reward, entries, MON_B)).toBe(0);
  });

  it('does not include a week before Monday, even when it has 4 Complete Days ending on Sunday', () => {
    const entries = ['2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22'].map(onTime);

    expect(computePot(reward, entries, '2026-11-22')).toBe(0);
    expect(computePot(reward, entries, MON_B)).toBe(12);
  });

  it('applies a proportional minimum in a partial first week', () => {
    // Started Thursday 2026-11-19: 4 days remain, so the minimum is 2.
    const thursdayReward = { startDate: '2026-11-19', tariff: 3 };
    const entries = ['2026-11-20', '2026-11-22'].map(onTime);

    expect(computePot(thursdayReward, entries, MON_B)).toBe(6);
  });

  it('keeps the normal minimum of 4 from the second week on', () => {
    const thursdayReward = { startDate: '2026-11-19', tariff: 3 };
    const entries = ['2026-11-23', '2026-11-24', '2026-11-25'].map(onTime);

    expect(computePot(thursdayReward, entries, MON_C)).toBe(0);
  });

  it('never counts days before the start date', () => {
    const thursdayReward = { startDate: '2026-11-19', tariff: 3 };
    const entries = ['2026-11-16', '2026-11-17', '2026-11-18'].map(onTime);

    expect(computePot(thursdayReward, entries, MON_B)).toBe(0);
  });

  it('counts a day recorded the following day, but not one recorded later', () => {
    const lateButInside: PotEntry = { date: '2026-11-17', recordedOn: '2026-11-18' };
    const tooLate: PotEntry = { date: '2026-11-18', recordedOn: '2026-11-20' };
    const others = ['2026-11-16', '2026-11-19', '2026-11-20'].map(onTime);

    // 3 on-time days + the late-but-inside one = 4 Complete Days; the too-late one earns nothing.
    expect(computePot(reward, [...others, lateButInside, tooLate], MON_B)).toBe(12);
  });

  it('counts several Entries on the same day as one Complete Day', () => {
    const entries = [
      ...['2026-11-16', '2026-11-17', '2026-11-18'].map(onTime),
      onTime('2026-11-18'),
      onTime('2026-11-18'),
    ];

    expect(computePot(reward, entries, MON_B)).toBe(0);
  });

  it('adds up every settled week', () => {
    const weekA = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20'].map(onTime);
    const weekB = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26'].map(onTime);

    expect(computePot(reward, [...weekA, ...weekB], MON_C)).toBe(15 + 12);
  });

  it('is zero before the Reward’s first week has settled', () => {
    expect(computePot(reward, ['2026-11-16'].map(onTime), '2026-11-18')).toBe(0);
  });
});

describe('computePot with a changed Tariff', () => {
  const entriesFor = (dates: string[]) => dates.map(onTime);
  const weekA = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20'];
  const weekB = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26'];

  it('settles each week at the Tariff it had, not the current one', () => {
    // Tariff is 5 now; before the week of Nov 23 it was 3.
    const reward = { startDate: MON_A, tariff: 5, previousTariffs: [{ until: MON_B, tariff: 3 }] };

    expect(computePot(reward, entriesFor([...weekA, ...weekB]), MON_C)).toBe(15 + 20);
  });

  it('uses the earliest superseded Tariff for the oldest weeks', () => {
    const reward = {
      startDate: MON_A,
      tariff: 7,
      previousTariffs: [
        { until: MON_B, tariff: 3 },
        { until: MON_C, tariff: 5 },
      ],
    };

    expect(computePot(reward, entriesFor([...weekA, ...weekB]), MON_C)).toBe(15 + 20);
  });
});

describe('settleWeeks', () => {
  it('reports each settled week with its Complete Days, minimum and earned amount', () => {
    const reward = { startDate: '2026-11-19', tariff: 3 };
    const entries = ['2026-11-20', '2026-11-22'].map(onTime);

    expect(settleWeeks(reward, entries, MON_B)).toEqual([
      { weekStart: MON_A, completeDays: 2, minimum: 2, earned: 6 },
    ]);
  });
});

describe('transferPrompts', () => {
  const weekA = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20'];
  const weekB = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26'];
  const reward = { startDate: MON_A, tariff: 3, price: 120 };

  it('gives one prompt per Earning Week for exactly what that week earned', () => {
    const entries = [...weekA, ...weekB].map(onTime);

    expect(transferPrompts(reward, entries, MON_C)).toEqual([
      { weekStart: MON_A, amount: 15 },
      { weekStart: MON_B, amount: 12 },
    ]);
  });

  it('gives no prompt for a week below the minimum', () => {
    const entries = ['2026-11-16', '2026-11-17', '2026-11-18'].map(onTime);

    expect(transferPrompts(reward, entries, MON_B)).toEqual([]);
  });

  it('gives no prompt before the week has settled', () => {
    expect(transferPrompts(reward, weekA.map(onTime), '2026-11-22')).toEqual([]);
  });

  it('caps the prompt of the week that reaches the price and prompts nothing after it', () => {
    const cheap = { startDate: MON_A, tariff: 3, price: 20 };
    const weekC = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03'];
    const entries = [...weekA, ...weekB, '2026-11-27', ...weekC].map(onTime);

    // Week A earns 15; week B (5 days) would earn 15 but only 5 remains; week C earns nothing more.
    expect(transferPrompts(cheap, entries, '2026-12-07')).toEqual([
      { weekStart: MON_A, amount: 15 },
      { weekStart: MON_B, amount: 5 },
    ]);
  });

  it('prompts at the Tariff each week had', () => {
    const changed = {
      startDate: MON_A,
      tariff: 5,
      price: 500,
      previousTariffs: [{ until: MON_B, tariff: 3 }],
    };

    expect(transferPrompts(changed, [...weekA, ...weekB].map(onTime), MON_C)).toEqual([
      { weekStart: MON_A, amount: 15 },
      { weekStart: MON_B, amount: 20 },
    ]);
  });
});

describe('withTransfers', () => {
  it('flags the weeks the User has marked, keeping the amount that was recorded', () => {
    const derived = [
      { weekStart: MON_A, amount: 15 },
      { weekStart: MON_B, amount: 12 },
    ];

    expect(withTransfers(derived, [{ weekStart: MON_A, amount: 15 }])).toEqual([
      { weekStart: MON_A, amount: 15, transferred: true },
      { weekStart: MON_B, amount: 12, transferred: false },
    ]);
  });

  it('keeps a marked week even if the weeks are no longer derived', () => {
    expect(withTransfers([], [{ weekStart: MON_A, amount: 15 }])).toEqual([
      { weekStart: MON_A, amount: 15, transferred: true },
    ]);
  });

  it('never alters a marked amount when the derived one has changed', () => {
    const derived = [{ weekStart: MON_A, amount: 9 }];

    expect(withTransfers(derived, [{ weekStart: MON_A, amount: 15 }])).toEqual([
      { weekStart: MON_A, amount: 15, transferred: true },
    ]);
  });

  it('orders prompts by week', () => {
    const derived = [{ weekStart: MON_C, amount: 4 }];

    expect(
      withTransfers(derived, [
        { weekStart: MON_B, amount: 12 },
        { weekStart: MON_A, amount: 15 },
      ]).map((p) => p.weekStart),
    ).toEqual([MON_A, MON_B, MON_C]);
  });
});

describe('flooredPot', () => {
  it('is the derived Pot when nothing was transferred', () => {
    expect(flooredPot(30, 0, 120)).toBe(30);
  });

  it('never drops below what was transferred', () => {
    expect(flooredPot(9, 15, 120)).toBe(15);
  });

  it('ignores a transferred total that is below the derived Pot', () => {
    expect(flooredPot(30, 15, 120)).toBe(30);
  });

  it('is capped at the price', () => {
    expect(flooredPot(200, 15, 120)).toBe(120);
  });
});

describe('transferPrompts of a Continuous Reward (no price)', () => {
  const reward = { startDate: MON_A, tariff: 3 };

  it('asks for exactly what each Earning Week earned, with no cap', () => {
    const weekA = ['16', '17', '18', '19', '20'].map((d) => onTime(`2026-11-${d}`));
    const weekB = ['23', '24', '25', '26'].map((d) => onTime(`2026-11-${d}`));

    expect(transferPrompts(reward, [...weekA, ...weekB], MON_C)).toEqual([
      { weekStart: MON_A, amount: 15 },
      { weekStart: MON_B, amount: 12 },
    ]);
  });

  it('asks for nothing for a week below the minimum', () => {
    const entries = ['16', '17', '18'].map((d) => onTime(`2026-11-${d}`));
    expect(transferPrompts(reward, entries, MON_B)).toEqual([]);
  });
});

describe('transferPrompts counts marked transfers first toward the price', () => {
  // Three settled weeks of 30 (tariff 10 × 3 days... use 6 days at 5).
  const reward = { startDate: MON_A, tariff: 5, price: 80 };
  const week = (monday: string) =>
    [0, 1, 2, 3, 4, 5].map((i) => {
      const d = new Date(Date.UTC(+monday.slice(0, 4), +monday.slice(5, 7) - 1, +monday.slice(8)) + i * 86_400_000);
      return onTime(d.toISOString().slice(0, 10));
    });
  const entries = [...week(MON_A), ...week(MON_B), ...week('2026-11-30')];

  it('without marks, caps the prompts in week order', () => {
    expect(transferPrompts(reward, entries, '2026-12-07')).toEqual([
      { weekStart: MON_A, amount: 30 },
      { weekStart: MON_B, amount: 30 },
      { weekStart: '2026-11-30', amount: 20 },
    ]);
  });

  it('lets the marked weeks consume the price before the unmarked ones', () => {
    const marked = [{ weekStart: '2026-11-30', amount: 30 }];
    expect(transferPrompts(reward, entries, '2026-12-07', marked)).toEqual([
      { weekStart: MON_A, amount: 30 },
      { weekStart: MON_B, amount: 20 },
    ]);
  });

  it('asks for nothing more when the marks already reach the price', () => {
    const marked = [{ weekStart: MON_A, amount: 80 }];
    expect(transferPrompts(reward, entries, '2026-12-07', marked)).toEqual([]);
  });
});

describe('flooredPot without a price', () => {
  it('is uncapped', () => {
    expect(flooredPot(500, 15, null)).toBe(500);
  });

  it('never drops below what was transferred', () => {
    expect(flooredPot(9, 15, null)).toBe(15);
  });
});

describe('lastWeekEarned', () => {
  const reward = { startDate: MON_A, tariff: 3 };

  it('is 0 before any week has settled', () => {
    expect(lastWeekEarned(reward, [], MON_A)).toBe(0);
  });

  it('is what the most recently settled week earned', () => {
    const entries = ['16', '17', '18', '19', '20'].map((d) => onTime(`2026-11-${d}`));
    expect(lastWeekEarned(reward, entries, MON_B)).toBe(15);
    expect(lastWeekEarned(reward, entries, MON_C)).toBe(0);
  });
});

describe('currentWeek', () => {
  // Thursday of week B.
  const THU_B = '2026-11-26';
  const reward = { startDate: MON_A, tariff: 3 };

  it('marks each day of the week as complete, open or closed', () => {
    const week = currentWeek(reward, [onTime('2026-11-23'), onTime('2026-11-24')], THU_B);
    expect(week.weekStart).toBe(MON_B);
    expect(week.days.map((d) => d.state)).toEqual([
      'complete', // Mon
      'complete', // Tue
      'open', // Wed: yesterday, still inside the Accrual Window
      'open', // Thu: today
      'open',
      'open',
      'open',
    ]);
    expect(week.days.at(-1)?.date).toBe('2026-11-29');
  });

  it('closes a day once it is past the Accrual Window without an Entry', () => {
    const week = currentWeek(reward, [], THU_B);
    expect(week.days.slice(0, 2).map((d) => d.state)).toEqual(['closed', 'closed']);
    expect(week.openDays).toBe(5);
  });

  it('earns nothing below the minimum and tariff × days from it', () => {
    const three = ['2026-11-23', '2026-11-24', '2026-11-25'].map(onTime);
    expect(currentWeek(reward, three, THU_B)).toMatchObject({ completeDays: 3, minimum: 4, earning: 0 });
    const four = [...three, onTime(THU_B)];
    expect(currentWeek(reward, four, THU_B)).toMatchObject({ completeDays: 4, earning: 12 });
  });

  it('ignores an Entry logged outside the Accrual Window', () => {
    const late = { date: '2026-11-23', recordedOn: '2026-11-25' };
    expect(currentWeek(reward, [late], THU_B).completeDays).toBe(0);
  });

  it('uses the first-week minimum and marks the days before the start as inactive', () => {
    const week = currentWeek({ startDate: '2026-11-25', tariff: 3 }, [], THU_B);
    expect(week.minimum).toBe(firstWeekMinimum('2026-11-25'));
    expect(week.days.slice(0, 2).map((d) => d.state)).toEqual(['inactive', 'inactive']);
    expect(week.days[2].state).toBe('open');
  });

  it('applies the Tariff in force for the unsettled week', () => {
    const changed = { startDate: MON_A, tariff: 5, previousTariffs: [{ until: MON_B, tariff: 3 }] };
    expect(currentWeek(changed, [], THU_B).tariff).toBe(5);
  });
});
