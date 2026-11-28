// Routine Complete Days (BR-003, BR-005). A pure, synchronous derivation shared
// by the backend read model and the client's offline overlay, so both feed the
// one settlement in `pot.ts` — there is no second implementation of it.
import { isInAccrualWindow, weekStartOf, type PotEntry } from '@habitsapp/shared/pot';

// The habits a Routine had before a change: "weeks starting before `until` (a
// Monday) were judged with `habitIds`". Mirrors the Tariff history, so a
// membership change only reaches weeks that have not settled yet.
export type MembershipChange = { until: string; habitIds: readonly number[] };

// The members a week is judged with: the earliest recorded set whose `until` is
// after the week, otherwise the current members. The current week therefore
// always uses the current members for all of its days (EDGE-001).
export function membersForWeek(
  current: readonly number[],
  previous: readonly MembershipChange[],
  weekStart: string,
): readonly number[] {
  let chosen: MembershipChange | undefined;
  for (const p of previous) {
    if (weekStart < p.until && (chosen === undefined || p.until < chosen.until)) chosen = p;
  }
  return chosen?.habitIds ?? current;
}

// One synthetic Entry per Routine Complete Day: a date on which every member
// habit has at least one Entry inside the Accrual Window. The synthetic Entry is
// recorded on its own date, so it is always inside the window itself.
export function routineCompleteEntries(input: {
  members: readonly number[];
  previous: readonly MembershipChange[];
  startDate: string;
  entriesByHabit: ReadonlyMap<number, readonly PotEntry[]>;
}): PotEntry[] {
  const { members, previous, startDate, entriesByHabit } = input;

  const datesByHabit = new Map<number, Set<string>>();
  const candidates = new Set<string>();
  for (const [habitId, list] of entriesByHabit) {
    const dates = new Set<string>();
    for (const e of list) {
      if (e.date < startDate || !isInAccrualWindow(e)) continue;
      dates.add(e.date);
      candidates.add(e.date);
    }
    datesByHabit.set(habitId, dates);
  }

  const complete: PotEntry[] = [];
  for (const date of [...candidates].sort()) {
    const weekMembers = membersForWeek(members, previous, weekStartOf(date));
    if (weekMembers.length === 0) continue;
    if (weekMembers.every((id) => datesByHabit.get(id)?.has(date))) {
      complete.push({ date, recordedOn: date });
    }
  }
  return complete;
}
