// Pot settlement (ADR 0005). A pure, synchronous function of
// (Entries, Reward configuration, today) — no I/O — so the backend read model
// and the client's offline overlay run the very same rules.
//
// All dates are `YYYY-MM-DD` calendar days; arithmetic goes through UTC
// midnights so a local time zone or DST shift can never move a day.

// The minimum Complete Days for a full Monday–Sunday week.
export const FULL_WEEK_MINIMUM = 4;

// What the Pot needs to know about one Entry: the day it is for, and the User's
// local day it was recorded on. An Entry earns only when it is recorded no later
// than the day after its date (the Accrual Window).
export type PotEntry = { date: string; recordedOn: string };

// `tariff` is the Tariff in force now. `previousTariffs` lists the Tariffs it
// replaced: each applies to the weeks that start before its `until` Monday
// (so a Tariff change only reaches weeks that have not settled yet — settled
// weeks keep the Tariff they settled with, which keeps the Pot a pure
// derivation).
// A pause of the Reward's habit (requirement 006), in the User's local days.
// Its Paused Days run from `pausedOn` up to the day before `resumedOn`; a pause
// still open (`resumedOn` null) runs on with no end. Pausing and resuming on the
// same day leaves no Paused Day.
export type PausePeriod = { pausedOn: string; resumedOn: string | null };

// `pauses` is the habit's pause history: a Paused Day is never a Complete Day
// and does not count against its week (BR-003).
export type PotReward = {
  startDate: string;
  tariff: number;
  previousTariffs?: readonly { until: string; tariff: number }[];
  pauses?: readonly PausePeriod[];
};

export type SettledWeek = {
  weekStart: string; // the Monday
  completeDays: number;
  minimum: number;
  earned: number; // 0 when below the minimum
};

const DAY_MS = 86_400_000;

function toMs(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromMs(ms: number): string {
  const d = new Date(ms);
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${d.getUTCFullYear()}-${mm}-${dd}`;
}

function addDays(iso: string, days: number): string {
  return fromMs(toMs(iso) + days * DAY_MS);
}

// The Monday on or before `iso`: the start of its Monday–Sunday week.
export function weekStartOf(iso: string): string {
  const dow = new Date(toMs(iso)).getUTCDay(); // 0 = Sunday
  return addDays(iso, -((dow + 6) % 7));
}

// The minimum Complete Days for a week with `countedDays` days that can count:
// a full week asks for 4, a shorter one for proportionally fewer, never below 1
// — and a week with nothing to count asks for nothing.
function minimumFor(countedDays: number): number {
  if (countedDays === 0) return 0;
  if (countedDays === 7) return FULL_WEEK_MINIMUM;
  return Math.max(1, Math.round((FULL_WEEK_MINIMUM / 7) * countedDays));
}

// Minimum Complete Days for the first week of a Reward started on `startDate`.
// A Monday start is a full week; otherwise the minimum shrinks in proportion to
// the days left (the start day included), never below 1.
export function firstWeekMinimum(startDate: string): number {
  const remainingDays = (toMs(addDays(weekStartOf(startDate), 6)) - toMs(startDate)) / DAY_MS + 1;
  return minimumFor(remainingDays);
}

export function isPausedDay(reward: Pick<PotReward, 'pauses'>, date: string): boolean {
  return (reward.pauses ?? []).some(
    (p) => p.pausedOn <= date && (p.resumedOn === null || date < p.resumedOn),
  );
}

// A day that can count toward the week: on or after the start date, not paused.
function isCountedDay(reward: PotReward, date: string): boolean {
  return date >= reward.startDate && !isPausedDay(reward, date);
}

// The minimum of the week starting `weekStart`: the partial-first-week rule,
// generalised to every day that cannot count (before the start, or paused).
function weekMinimum(reward: PotReward, weekStart: string): number {
  let counted = 0;
  for (let i = 0; i < 7; i++) if (isCountedDay(reward, addDays(weekStart, i))) counted++;
  return minimumFor(counted);
}

function completeDatesOf(reward: PotReward, entries: readonly PotEntry[]): Set<string> {
  const completeDates = new Set<string>();
  for (const e of entries) {
    if (isCountedDay(reward, e.date) && isInAccrualWindow(e)) completeDates.add(e.date);
  }
  return completeDates;
}

function tariffForWeek(reward: PotReward, weekStart: string): number {
  let chosen: { until: string; tariff: number } | undefined;
  for (const p of reward.previousTariffs ?? []) {
    if (weekStart < p.until && (chosen === undefined || p.until < chosen.until)) chosen = p;
  }
  return chosen?.tariff ?? reward.tariff;
}

// An Entry earns only when it was recorded no later than the day after its date.
export function isInAccrualWindow(entry: PotEntry): boolean {
  return entry.recordedOn <= addDays(entry.date, 1);
}

// Every week that has settled by `today`, oldest first. A week settles on the
// Monday after it ends, because Sunday's Entries stay inside the Accrual Window
// until then.
export function settleWeeks(
  reward: PotReward,
  entries: readonly PotEntry[],
  today: string,
): SettledWeek[] {
  const completeDates = completeDatesOf(reward, entries);

  const weeks: SettledWeek[] = [];
  const firstMonday = weekStartOf(reward.startDate);
  for (let weekStart = firstMonday; addDays(weekStart, 7) <= today; weekStart = addDays(weekStart, 7)) {
    let completeDays = 0;
    for (let i = 0; i < 7; i++) {
      if (completeDates.has(addDays(weekStart, i))) completeDays++;
    }
    const minimum = weekMinimum(reward, weekStart);
    const earned =
      completeDays > 0 && completeDays >= minimum ? tariffForWeek(reward, weekStart) * completeDays : 0;
    weeks.push({ weekStart, completeDays, minimum, earned });
  }
  return weeks;
}

export function computePot(
  reward: PotReward,
  entries: readonly PotEntry[],
  today: string,
): number {
  return settleWeeks(reward, entries, today).reduce((sum, w) => sum + w.earned, 0);
}

export type TransferPrompt = { weekStart: string; amount: number };

// The weekly transfer prompts of a Reward: for each settled Earning Week, the
// amount the User should move — exactly what that week earned. A Continuous
// Reward (no price) is never capped. For a Reward with a price, the transfers
// the User already marked consume the price first (ADR 0006), and the unmarked
// weeks are then capped in week order against what is left; marked weeks are
// never prompted again nor altered. Like the Pot, a pure derivation.
export function transferPrompts(
  reward: PotReward & { price?: number | null },
  entries: readonly PotEntry[],
  today: string,
  marked: readonly TransferPrompt[] = [],
): TransferPrompt[] {
  const markedWeeks = new Set(marked.map((m) => m.weekStart));
  let remaining =
    reward.price == null ? Infinity : reward.price - marked.reduce((sum, m) => sum + m.amount, 0);
  const prompts: TransferPrompt[] = [];
  for (const week of settleWeeks(reward, entries, today)) {
    if (markedWeeks.has(week.weekStart)) continue;
    const amount = Math.min(week.earned, remaining);
    if (amount <= 0) continue;
    prompts.push({ weekStart: week.weekStart, amount });
    remaining -= amount;
  }
  return prompts;
}

// What the most recently settled Earning Week earned (0 when it fell below the
// minimum, or when no week has settled yet).
export function lastWeekEarned(
  reward: PotReward,
  entries: readonly PotEntry[],
  today: string,
): number {
  return settleWeeks(reward, entries, today).at(-1)?.earned ?? 0;
}

// A weekly prompt together with whether the User has marked it as transferred.
export type TransferPromptStatus = TransferPrompt & { transferred: boolean };

// Merges the derived prompts with the transfers the User has recorded. A marked
// week keeps the amount that was recorded — it is never altered, even if the
// Entries it came from have since changed or vanished — while unmarked weeks
// stay as freshly derived. Ordered by week.
export function withTransfers(
  derived: readonly TransferPrompt[],
  transfers: readonly TransferPrompt[],
): TransferPromptStatus[] {
  const marked = new Map(transfers.map((t) => [t.weekStart, t.amount]));
  const merged: TransferPromptStatus[] = transfers.map((t) => ({
    weekStart: t.weekStart,
    amount: t.amount,
    transferred: true,
  }));
  for (const p of derived) {
    if (!marked.has(p.weekStart)) merged.push({ ...p, transferred: false });
  }
  return merged.sort((a, b) => (a.weekStart < b.weekStart ? -1 : a.weekStart > b.weekStart ? 1 : 0));
}

// The Pot a User sees: what the Entries derive, but never below what they have
// already moved (BR-009 — correcting the log must not contradict money that
// really left), and never above the price. A Continuous Reward has no price
// (`null`), so its total is not capped.
export function flooredPot(
  derived: number,
  transferredTotal: number,
  price: number | null,
): number {
  const floored = Math.max(derived, transferredTotal);
  return price === null ? floored : Math.min(price, floored);
}

// How a day of the current week stands for a Reward:
// - `complete`: it has an Entry inside the Accrual Window
// - `open`: it can still become complete (yesterday, today or a day still ahead)
// - `closed`: it is past the Accrual Window without an Entry
// - `inactive`: it is before the Reward's start date and can never count
// - `paused`: the habit is paused that day, so it neither counts nor is missed
export type WeekDayState = 'complete' | 'open' | 'closed' | 'inactive' | 'paused';

export type CurrentWeek = {
  weekStart: string; // the Monday
  days: { date: string; state: WeekDayState }[]; // Monday to Sunday
  completeDays: number;
  minimum: number;
  openDays: number; // how many days can still become complete
  earning: number; // what the week earns as it stands now (0 below the minimum)
  tariff: number; // the Tariff this week settles with
};

// The week that contains `today`, which has not settled yet: what it would earn
// if it settled as it stands, and how much room is left to reach its minimum.
// Same rules as `settleWeeks`, so the Home preview never disagrees with the
// Monday settlement.
export function currentWeek(
  reward: PotReward,
  entries: readonly PotEntry[],
  today: string,
): CurrentWeek {
  const weekStart = weekStartOf(today);
  const yesterday = addDays(today, -1);
  const completeDates = completeDatesOf(reward, entries);

  const days: CurrentWeek['days'] = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(weekStart, i);
    let state: WeekDayState;
    if (date < reward.startDate) state = 'inactive';
    else if (isPausedDay(reward, date)) state = 'paused';
    else if (completeDates.has(date)) state = 'complete';
    else if (date >= yesterday) state = 'open';
    else state = 'closed';
    days.push({ date, state });
  }

  const completeDays = days.filter((d) => d.state === 'complete').length;
  const minimum = weekMinimum(reward, weekStart);
  const tariff = tariffForWeek(reward, weekStart);
  return {
    weekStart,
    days,
    completeDays,
    minimum,
    openDays: days.filter((d) => d.state === 'open').length,
    earning: completeDays > 0 && completeDays >= minimum ? tariff * completeDays : 0,
    tariff,
  };
}
