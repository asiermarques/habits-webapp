import { describe, it, expect } from 'vitest';
import { computePot, type PotEntry } from '@habitsapp/shared/pot';
import {
  membersForWeek,
  routineCompleteEntries,
  type MembershipChange,
} from '@habitsapp/shared/routine';

// 2026-11-16 is a Monday. Week A = Nov 16–22, week B = Nov 23–29.
const MON_A = '2026-11-16';
const MON_B = '2026-11-23';
const MON_C = '2026-11-30';

const onTime = (date: string): PotEntry => ({ date, recordedOn: date });

function entries(byHabit: Record<number, PotEntry[]>): Map<number, PotEntry[]> {
  return new Map(Object.entries(byHabit).map(([id, list]) => [Number(id), list]));
}

describe('membersForWeek', () => {
  it('uses the current members when no change is recorded', () => {
    expect(membersForWeek([1, 2], [], MON_A)).toEqual([1, 2]);
  });

  it('uses the earliest recorded set that applies until a later Monday', () => {
    const previous: MembershipChange[] = [
      { until: MON_B, habitIds: [1, 2] },
      { until: MON_C, habitIds: [1, 2, 3] },
    ];

    expect(membersForWeek([1, 2, 3, 4], previous, MON_A)).toEqual([1, 2]);
    expect(membersForWeek([1, 2, 3, 4], previous, MON_B)).toEqual([1, 2, 3]);
    expect(membersForWeek([1, 2, 3, 4], previous, MON_C)).toEqual([1, 2, 3, 4]);
  });
});

describe('routineCompleteEntries', () => {
  it('yields one entry per day on which every member has an Entry', () => {
    const result = routineCompleteEntries({
      members: [1, 2],
      previous: [],
      startDate: MON_A,
      entriesByHabit: entries({
        1: [onTime('2026-11-16'), onTime('2026-11-17')],
        2: [onTime('2026-11-17'), onTime('2026-11-18')],
      }),
    });

    expect(result).toEqual([onTime('2026-11-17')]);
  });

  it('does not count an Entry outside the Accrual Window', () => {
    const result = routineCompleteEntries({
      members: [1, 2],
      previous: [],
      startDate: MON_A,
      entriesByHabit: entries({
        1: [onTime('2026-11-16')],
        2: [{ date: '2026-11-16', recordedOn: '2026-11-18' }],
      }),
    });

    expect(result).toEqual([]);
  });

  it('ignores days before the start date', () => {
    const result = routineCompleteEntries({
      members: [1, 2],
      previous: [],
      startDate: '2026-11-17',
      entriesByHabit: entries({ 1: [onTime('2026-11-16')], 2: [onTime('2026-11-16')] }),
    });

    expect(result).toEqual([]);
  });

  it('judges each week with the members in force for that week', () => {
    // Week A was judged with {1,2}; since week B the Routine also needs 3.
    const result = routineCompleteEntries({
      members: [1, 2, 3],
      previous: [{ until: MON_B, habitIds: [1, 2] }],
      startDate: MON_A,
      entriesByHabit: entries({
        1: [onTime('2026-11-16'), onTime('2026-11-23')],
        2: [onTime('2026-11-16'), onTime('2026-11-23')],
        3: [],
      }),
    });

    expect(result).toEqual([onTime('2026-11-16')]);
  });

  it('feeds the shared settlement: 4 complete days and 2 partial earn tariff x 4', () => {
    const result = routineCompleteEntries({
      members: [1, 2],
      previous: [],
      startDate: MON_A,
      entriesByHabit: entries({
        1: ['16', '17', '18', '19', '20', '21'].map((d) => onTime(`2026-11-${d}`)),
        2: ['16', '17', '18', '19'].map((d) => onTime(`2026-11-${d}`)),
      }),
    });

    expect(computePot({ startDate: MON_A, tariff: 2 }, result, MON_B)).toBe(8);
  });
});
