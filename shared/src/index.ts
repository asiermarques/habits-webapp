// Shared types between backend and frontend.
// Will grow with each slice.

export type HealthResponse = {
  ok: boolean;
};

// Global app settings shared across all users.
export const SUPPORTED_CURRENCIES = ['EUR', 'USD', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD'] as const;
export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];

export const SUPPORTED_LOCALES = ['en', 'es'] as const;
export type LocaleCode = (typeof SUPPORTED_LOCALES)[number];

export type AppSettings = {
  currency: CurrencyCode;
  locale: LocaleCode;
};

export type UpdateCurrencyBody = {
  currency: CurrencyCode;
};

export type UpdateLocaleBody = {
  locale: LocaleCode;
};

export type User = {
  id: number;
  name: string;
  isDefault: boolean;
  createdAt: string;
};

export type CreateUserBody = {
  name: string;
};

export type UpdateUserBody = {
  name?: string;
  isDefault?: boolean;
};

export type HabitType = 'workout' | 'writing' | 'custom';

export const HABIT_TYPES: HabitType[] = ['workout', 'writing', 'custom'];

export const HABIT_CURATED_COLORS = [
  '#f43f5e', '#f97316', '#f59e0b', '#eab308',
  '#84cc16', '#22c55e', '#10b981', '#14b8a6',
  '#06b6d4', '#0ea5e9', '#3b82f6', '#6366f1',
  '#8b5cf6', '#a855f7', '#d946ef', '#ec4899',
  '#94a3b8', '#64748b', '#475569', '#1e293b', '#0f172a',
] as const;

export const HABIT_NEGATIVE_COLOR = '#ef4444';

export type HabitDefinition = {
  id: number;
  userId: number;
  name: string;
  type: HabitType;
  positive: boolean;
  color: string;
  createdAt: string;
  hasEntries: boolean;
  // True once the User archived the habit: it keeps its Entries but leaves every
  // active surface and accepts no change. One-way.
  archived: boolean;
  // True while the User has the habit paused: it accepts no new Entry and leaves
  // the log picker, its Routines and the Metrics main view, but stays editable.
  // Reversible: resuming clears it.
  paused: boolean;
  // How many Entries the habit has. Response-only; what "Delete completely" removes.
  entryCount: number;
};

export type CreateHabitDefinitionBody = {
  userId: number;
  name: string;
  type: HabitType;
  positive?: boolean;
  color?: string;
};

export type UpdateHabitDefinitionBody = {
  name?: string;
  type?: HabitType;
  positive?: boolean;
  color?: string;
};

// --- Entries ---

// Type-specific payloads. Units: duration/time in minutes, distance in km,
// weight in kg. All optional fields may be null when absent.
export type WorkoutData = {
  duration: number;
  distance?: number | null;
  weight?: number | null;
  number?: number | null;
  notes?: string | null;
};

export type WritingData = {
  words: number;
  time?: number | null;
};

export type CustomData = {
  number?: number | null;
  amount?: number | null;
  duration?: number | null;
};

export type EntryData = WorkoutData | WritingData | CustomData;

export type Entry = {
  id: number;
  habitDefinitionId: number;
  userId: number;
  date: string; // YYYY-MM-DD
  createdAt: string;
  type: HabitType; // denormalized from the linked definition for convenience
  data: EntryData;
};

export type EntryCursor = {
  date: string;
  id: number;
};

export type EntriesPage = {
  items: Entry[];
  nextCursor: EntryCursor | null;
};

export type CreateEntryBody = {
  habitDefinitionId: number;
  userId: number;
  date: string;
  data: EntryData;
  // The User's local day the Entry was logged on. Feeds the Reward Accrual
  // Window; the server cannot derive it (created_at is UTC and, offline, the
  // sync moment).
  recordedOn?: string;
  // Opaque, client-generated (002-entry-sync-protocol, GRISK-001). Identifies
  // the *change*, never the Entry — never derived from Entry Data.
  idempotencyKey?: string;
};

export type UpdateEntryBody = {
  date?: string;
  data?: EntryData;
  // Applied only when `date` actually changes (a re-dated Entry is re-recorded).
  recordedOn?: string;
  idempotencyKey?: string;
};

export type DeleteEntryBody = {
  idempotencyKey?: string;
};

// --- Metrics ---

export type HabitCount = {
  habitDefinitionId: number;
  count: number;
};

export type WeekDayMetrics = {
  date: string; // YYYY-MM-DD
  // Sparse: only habits with at least one entry on this date appear here.
  counts: HabitCount[];
};

export type WeeklyMetrics = {
  weekStart: string; // Monday, YYYY-MM-DD
  weekEnd: string;   // Sunday, YYYY-MM-DD
  // Always 7 entries, Mon..Sun.
  days: WeekDayMetrics[];
};

// --- Last 3 months metrics (Slice 5) ---
//
// Range is 13 complete Mon..Sun weeks ending with the week that contains the
// anchor day (today by default). That gives ~91 days, the closest week-aligned
// approximation of "last 3 months".

export type ByTypeWeek = {
  weekStart: string; // Monday, YYYY-MM-DD
  weekEnd: string;   // Sunday, YYYY-MM-DD
  workout: number;
  writing: number;
  custom: number;
};

export type ByTypeMetrics = {
  rangeStart: string; // Monday of the earliest week
  rangeEnd: string;   // Sunday of the latest week
  weeks: ByTypeWeek[]; // length 13, oldest first
};

export type ByHabitWeek = {
  weekStart: string; // Monday, YYYY-MM-DD
  weekEnd: string;   // Sunday, YYYY-MM-DD
  habits: HabitCount[]; // sparse: only habits with entries appear
};

export type ByHabitMetrics = {
  rangeStart: string; // Monday of the earliest week
  rangeEnd: string;   // Sunday of the latest week
  weeks: ByHabitWeek[]; // length 13, oldest first
};

export type HeatmapDay = {
  date: string; // YYYY-MM-DD
  count: number;
};

export type HabitHeatmap = {
  habitDefinitionId: number;
  // Sparse: only days with at least one entry are listed.
  days: HeatmapDay[];
};

export type HeatmapMetrics = {
  rangeStart: string; // Monday of the earliest week
  rangeEnd: string;   // Sunday of the latest week
  habits: HabitHeatmap[];
  // Heatmaps of the User's Archived Habits, same range and ordering as `habits`.
  archivedHabits: HabitHeatmap[];
  // Heatmaps of the User's Paused Habits, same range and ordering as `habits`.
  pausedHabits: HabitHeatmap[];
};

// Last 30 days summary — drives the four score cards on the Metrics page.
//
// `mostRegistered`: highest non-zero repetition count in the window, or null
//                   if there are no entries.
// `leastRegistered`: lowest count across *all* the user's habit definitions —
//                    habits with zero entries can win this card (count: 0).
//                    Null only if the user has no habits at all.
// `badHabitsTotalCost`: sum of the `amount` (cost) field across custom entries
//                       belonging to negative ("bad") habits. Only custom
//                       habits can be negative and `amount` is custom-only.
// `activeHabitsCount`: number of distinct habits with at least one entry.
export type SummaryMetrics = {
  rangeStart: string; // inclusive, YYYY-MM-DD
  rangeEnd: string;   // inclusive (anchor day)
  mostRegistered: HabitCount | null;
  leastRegistered: HabitCount | null;
  badHabitsTotalCost: number;
  activeHabitsCount: number;
};

// ---------------------------------------------------------------------------
// Auth — instance password gate
//
// A deployment-level barrier, NOT per-User authentication. One shared password
// (env-configured) unlocks the whole instance; when unconfigured the gate is
// disabled (fail-open). See docs/PRODUCT.md "Product decisions worth knowing".

// Returned by GET /api/auth/status so the client knows whether to show the
// unlock screen. `authenticated` is always true when `gated` is false.
export type GateStatus = {
  gated: boolean;
  authenticated: boolean;
};

// Returned by POST /api/auth/login.
export type GateLoginResponse = {
  authenticated: boolean;
};

// --- Backup (import/export of a single user's definitions + entries) ---

export const BACKUP_VERSION = 1;

// A habit definition as it appears in a backup bundle. Identified by `name`
// (ids are instance-local and not portable across instances).
export type BackupHabitDefinition = {
  name: string;
  type: HabitType;
  positive: boolean;
  color: string;
  // Bundle-local key (never a database id) that entries cite as `habitKey`, so
  // an Archived and an active habit sharing a name keep separate Entries.
  // Absent in bundles from before archiving.
  key?: string;
  // True for an Archived Habit; absent means active.
  archived?: boolean;
  // True for a Paused Habit; absent means unpaused. Only the current state is
  // kept, not the pause history (Rewards are not in a Backup).
  paused?: boolean;
};

// An entry in a backup bundle, linked to its definition by `habitName`.
export type BackupEntry = {
  habitName: string;
  // The `key` of the habit definition this entry belongs to. When absent (older
  // bundles) the entry resolves by `habitName`, preferring the active habit.
  habitKey?: string;
  date: string; // YYYY-MM-DD
  data: EntryData;
};

// The full export/import payload for one user.
export type BackupBundle = {
  version: number;
  exportedAt: string; // YYYY-MM-DD, informational
  habitDefinitions: BackupHabitDefinition[];
  entries: BackupEntry[];
};

// Summary returned by POST /api/backup/import (merge-skip semantics).
export type ImportResult = {
  habitsCreated: number;
  habitsSkipped: number;
  entriesCreated: number;
  entriesSkipped: number;
};

// Response of GET /api/sync/version — an opaque change token for one User's
// view of the instance (their data plus the instance-wide bits). Clients hold
// the last value they saw and compare for equality to decide whether anything
// needs refetching; the format is not part of the contract, so never parse it.
export type DataVersionResponse = {
  version: string;
};

// Type-only (erased at runtime, so Node never has to resolve it): the prompt
// shape is owned by the pure settlement module in ./pot.ts.
import type { TransferPrompt, TransferPromptStatus } from './pot.js';
export type { TransferPrompt, TransferPromptStatus };

// --- Rewards ---
// A Reward is what a single positive Habit Definition accrues money toward
// (ADR 0005, ADR 0006). A Priced Reward answers "what is this habit for?" with a
// named thing and a price; a Continuous Reward has only a Tariff, no name and no
// price, and is never achieved. Money amounts are in the global Currency.
export type RewardStatus = 'active' | 'achieved' | 'abandoned';
export type RewardKind = 'priced' | 'continuous';

type RewardBase = {
  id: number;
  userId: number;
  habitDefinitionId: number | null;
  // A Reward belongs to a habit or to a Routine (requirement 003). Null once the
  // Routine was deleted; the history keeps its name in `routineName`.
  routineId?: number | null;
  tariff: number;
  status: RewardStatus;
  startDate: string; // YYYY-MM-DD, the User's local creation day
  createdAt: string;
};

export type PricedReward = RewardBase & { kind: 'priced'; name: string; price: number };
export type ContinuousReward = RewardBase & { kind: 'continuous' };
export type Reward = PricedReward | ContinuousReward;

// A Reward as listed: `pot` is the derived money accrued so far, in the global
// Currency, windowed against the User's local `today`. For a Continuous Reward
// it is the total it has earned, uncapped.
export type RewardWithPot = Reward & { pot: number };

// What an active Reward carries besides the derived `pot`: what a client needs
// to recompute the Pot with its own pending offline Entry changes applied
// (BR-007): the dates of the Entries inside the Accrual Window (one per Entry)
// and the Tariffs it used to have, plus the pause history of its habit
// (requirement 006; always empty for a Routine Reward, whose habits leave it
// when paused).
// Set on a Routine Reward: the Routine and, per member habit, the dates of its
// Entries inside the Accrual Window, so a client can apply queued Entries per
// habit before deriving Routine Complete Days. `earningDates` is then the list
// of Routine Complete Days.
export type ActiveRewardRoutine = {
  id: number;
  name: string;
  habitDefinitionIds: number[];
  previousMembers: { until: string; habitIds: number[] }[];
};

type ActiveRewardExtras = {
  earningDates: string[];
  routine?: ActiveRewardRoutine;
  habitEarningDates?: Record<number, string[]>;
  previousTariffs: { until: string; tariff: number }[];
  pauses: { pausedOn: string; resumedOn: string | null }[];
  prompts: TransferPromptStatus[];
};

export type ActivePricedReward = PricedReward & { pot: number } & ActiveRewardExtras;
// `lastWeekEarned` is what the most recently settled Earning Week earned.
export type ActiveContinuousReward = ContinuousReward & { pot: number; lastWeekEarned: number } & ActiveRewardExtras;
export type ActiveReward = ActivePricedReward | ActiveContinuousReward;

// An entry of the Reward history. `habitName` says what the Reward was for; it
// is null only when the habit was deleted before the name could be kept.
export type RewardHistoryItem = RewardWithPot & {
  habitName: string | null;
  // The Routine's name for a Routine Reward (kept after the Routine is deleted).
  routineName?: string | null;
  prompts: TransferPromptStatus[];
};

// A Reward is created on exactly one of a habit or a Routine.
type RewardTarget =
  | { habitDefinitionId: number; routineId?: never }
  | { routineId: number; habitDefinitionId?: never };

export type CreateRewardInput = RewardTarget &
  (
    | {
        kind: 'priced';
        userId: number;
        name: string;
        price: number;
        tariff: number;
        startDate: string; // YYYY-MM-DD, the User's local today
      }
    | {
        kind: 'continuous';
        userId: number;
        tariff: number;
        startDate: string;
      }
  );

// --- Routines ---

// A named set of Positive Habits that is complete on a day when every one of
// them has an Entry that day (requirement 003). Not a goal and not a category.
export type Routine = {
  id: number;
  userId: number;
  name: string;
  habitDefinitionIds: number[];
  createdAt: string;
};

export type CreateRoutineBody = {
  userId: number;
  name: string;
  habitDefinitionIds: number[];
};

export type UpdateRoutineBody = {
  userId: number;
  name?: string;
  habitDefinitionIds?: number[];
  // The User's local day. A membership change reaches only the weeks that have
  // not settled by then; defaults to the server's UTC day.
  today?: string;
};

// Today's standing of one Routine: complete when every member has an Entry today.
export type RoutineToday = {
  routineId: number;
  name: string;
  complete: boolean;
  done: number[]; // member habit ids with an Entry today
  missing: number[]; // member habit ids with none
  // Entries dated today per member habit id, so a client can apply queued
  // deletions without guessing whether another Entry remains that day.
  counts: Record<number, number>;
};
