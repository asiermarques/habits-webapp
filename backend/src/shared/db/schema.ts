import { sql } from 'drizzle-orm';
import { check, integer, primaryKey, sqliteTable, text, real } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});

export type DbUser = typeof users.$inferSelect;
export type DbInsertUser = typeof users.$inferInsert;

export const habitDefinitions = sqliteTable('habit_definitions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  type: text('type', { enum: ['workout', 'writing', 'custom'] }).notNull(),
  positive: integer('positive', { mode: 'boolean' }).notNull().default(true),
  color: text('color').notNull(),
  // Set when the User archives the habit (one-way). NULL = active. Nothing reads
  // the timestamp itself; it only keeps the column nullable for existing rows.
  archivedAt: text('archived_at'),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});

// Every pause of a Habit Definition, kept as history rather than a flag (BR-004),
// so the Pot of any week is derived with the Paused Days that applied to it.
// Both days are the User's local day. Paused Days run from `pausedOn` up to the
// day before `resumedOn` (pausing and resuming on the same day leaves none).
// `resumedOn` NULL = paused now; at most one such row per habit.
export const habitPauses = sqliteTable('habit_pauses', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  habitDefinitionId: integer('habit_definition_id')
    .notNull()
    .references(() => habitDefinitions.id, { onDelete: 'cascade' }),
  pausedOn: text('paused_on').notNull(), // ISO YYYY-MM-DD
  resumedOn: text('resumed_on'), // ISO YYYY-MM-DD, exclusive
});

export type DbHabitDefinition = typeof habitDefinitions.$inferSelect;
export type DbInsertHabitDefinition = typeof habitDefinitions.$inferInsert;

export const entries = sqliteTable('entries', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  habitDefinitionId: integer('habit_definition_id')
    .notNull()
    .references(() => habitDefinitions.id, { onDelete: 'restrict' }),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  date: text('date').notNull(), // ISO YYYY-MM-DD
  // The User's local day the Entry was logged (or last re-dated) on, sent by the
  // client. The Reward Accrual Window compares it with `date`: `created_at` is
  // server UTC and, for an Entry queued offline, the sync moment, so neither can
  // answer "was this logged within a day of its date?". NULL (legacy rows,
  // backup restores, keyless clients) means "no reliable record" and is treated
  // as inside the window.
  recordedOn: text('recorded_on'),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});

export type DbEntry = typeof entries.$inferSelect;
export type DbInsertEntry = typeof entries.$inferInsert;

export const entryWorkoutData = sqliteTable('entry_workout_data', {
  entryId: integer('entry_id')
    .primaryKey()
    .references(() => entries.id, { onDelete: 'cascade' }),
  duration: integer('duration').notNull(), // minutes
  distance: real('distance'), // km
  weight: real('weight'), // kg
  number: real('number'), // repetitions
  notes: text('notes'),
});

export const entryWritingData = sqliteTable('entry_writing_data', {
  entryId: integer('entry_id')
    .primaryKey()
    .references(() => entries.id, { onDelete: 'cascade' }),
  words: integer('words').notNull(),
  time: integer('time'), // minutes
});

export const entryCustomData = sqliteTable('entry_custom_data', {
  entryId: integer('entry_id')
    .primaryKey()
    .references(() => entries.id, { onDelete: 'cascade' }),
  number: real('number'),
  amount: real('amount'),
  duration: integer('duration'), // minutes
});

// Singleton key/value store for app-wide settings (shared across all users).
// Currently used for the bad-habit cost currency code.
export const appSettings = sqliteTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

// Dedupe store for the Entry sync protocol (002-entry-sync-protocol,
// GRISK-001): one row per applied Idempotency Key, so a retried push replays
// the recorded outcome instead of re-applying. `entryId` is a plain column,
// not an FK — the record must outlive the Entry it describes (a delete
// mustn't cascade-erase the very key that dedupes its own retry), and it is
// opaque bookkeeping, not a relational reference. `responseBody` is the
// JSON-serialized Entry for create/update replay; null for a delete (whose
// only recorded outcome is "already gone, done").
export const appliedIdempotencyKeys = sqliteTable('applied_idempotency_keys', {
  key: text('key').primaryKey(),
  entryId: integer('entry_id'),
  responseBody: text('response_body'),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});

export type DbAppliedIdempotencyKey = typeof appliedIdempotencyKeys.$inferSelect;

// Monotonic change counters, one row per scope ('global', 'user:<id>'), bumped
// inside the same transaction as every write another device could need to see.
// `GET /api/sync/version` reads them so a client can ask "has anything changed?"
// in one tiny request instead of periodically refetching entries and metrics.
//
// A counter rather than a timestamp: it moves for updates and deletes too,
// which a max(created_at) over the data tables would miss entirely (an edited
// Entry keeps its created_at; a deleted one leaves nothing behind). It is
// bookkeeping, not data — nothing references it, and it is never exported,
// backed up, or shown to the user.
export const dataVersions = sqliteTable('data_versions', {
  scope: text('scope').primaryKey(),
  version: integer('version').notNull().default(0),
});

export type DbDataVersion = typeof dataVersions.$inferSelect;

// A Reward: what a positive Habit Definition is "for" (ADR 0005). `startDate`
// is the User's local creation day (accrual counts from it). The FK is
// nullable with SET NULL so a Reward outlives its habit and stays in the
// history after the habit is deleted. The Pot is never stored here — it is a
// read model derived from Entries.
export const rewards = sqliteTable('rewards', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  habitDefinitionId: integer('habit_definition_id').references(() => habitDefinitions.id, {
    onDelete: 'set null',
  }),
  // 'priced' has a name and a price; 'continuous' has neither (ADR 0006).
  kind: text('kind', { enum: ['priced', 'continuous'] }).notNull().default('priced'),
  name: text('name'),
  price: real('price'),
  tariff: real('tariff').notNull(),
  status: text('status', { enum: ['active', 'achieved', 'abandoned'] })
    .notNull()
    .default('active'),
  startDate: text('start_date').notNull(), // ISO YYYY-MM-DD
  // The Pot the Reward ended at, recorded when it leaves `active` (achieved or
  // abandoned). Derived Pots can change when Entries are edited later; a closed
  // Reward must keep what it reached. NULL while active.
  finalPot: real('final_pot'),
  // The User's local day the Reward left `active`. Weekly transfer prompts of a
  // closed Reward are derived as of this day, so weeks that settle afterwards do
  // not ask the User for money toward a Reward that is over. NULL while active
  // (and on rows closed before this column existed).
  closedOn: text('closed_on'),
  // The habit's name, kept when its Habit Definition is deleted so the history
  // can still say what the Reward was for. NULL otherwise: while the habit
  // exists the history reads its current name.
  habitName: text('habit_name'),
  // A Reward belongs to a habit XOR a Routine at creation (ADR 0005 as extended
  // by requirement 003). SET NULL keeps a closed Reward in the history after its
  // Routine is deleted, and `routineName` / `routineSnapshot` keep what the
  // history needs from it: the name and the members its weeks were judged with.
  routineId: integer('routine_id').references(() => routines.id, { onDelete: 'set null' }),
  routineName: text('routine_name'),
  routineSnapshot: text('routine_snapshot'), // JSON { habitIds, previous: [{until, habitIds}] }
  createdAt: text('created_at')
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
}, (t) => [
  check(
    'rewards_kind_shape',
    sql`(${t.kind} = 'priced' AND ${t.name} IS NOT NULL AND ${t.price} IS NOT NULL) OR (${t.kind} = 'continuous' AND ${t.name} IS NULL AND ${t.price} IS NULL)`,
  ),
]);

// Tariffs a Reward used to have. A row says "weeks starting before `untilWeek`
// (a Monday) were earned at `tariff`", so a Tariff edit never rewrites settled
// weeks. Configuration, not accrual state: the Pot stays derived (BR-004).
export const rewardTariffHistory = sqliteTable(
  'reward_tariff_history',
  {
    rewardId: integer('reward_id')
      .notNull()
      .references(() => rewards.id, { onDelete: 'cascade' }),
    untilWeek: text('until_week').notNull(), // ISO Monday, exclusive
    tariff: real('tariff').notNull(),
  },
  (t) => [primaryKey({ columns: [t.rewardId, t.untilWeek] })],
);

// A weekly transfer prompt the User has marked as transferred: the week it was
// for and the full amount, recorded as it stood. Command state, not accrual
// state — marking never touches the Pot (BR-005), and a marked amount is never
// altered by later recalculations (BR-009).
export const rewardTransfers = sqliteTable(
  'reward_transfers',
  {
    rewardId: integer('reward_id')
      .notNull()
      .references(() => rewards.id, { onDelete: 'cascade' }),
    weekStart: text('week_start').notNull(), // ISO Monday
    amount: real('amount').notNull(),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (t) => [primaryKey({ columns: [t.rewardId, t.weekStart] })],
);

export type DbReward = typeof rewards.$inferSelect;
export type DbInsertReward = typeof rewards.$inferInsert;

// A Routine: a named set of Positive Habits of one User, complete on a day when
// every member has an Entry that day (requirement 003).
export const routines = sqliteTable('routines', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});

export const routineHabits = sqliteTable(
  'routine_habits',
  {
    routineId: integer('routine_id')
      .notNull()
      .references(() => routines.id, { onDelete: 'cascade' }),
    habitDefinitionId: integer('habit_definition_id')
      .notNull()
      .references(() => habitDefinitions.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
  },
  (t) => [primaryKey({ columns: [t.routineId, t.habitDefinitionId] })],
);

export type DbRoutine = typeof routines.$inferSelect;

// The habits a Routine had before a change: "weeks starting before `untilWeek`
// (a Monday) were judged with these habits". Mirrors `reward_tariff_history`, so
// a membership change never rewrites a settled week (BR-005). No FK on the habit:
// a deleted habit must keep counting for the weeks it was a member of.
export const routineMembershipHistory = sqliteTable(
  'routine_membership_history',
  {
    routineId: integer('routine_id')
      .notNull()
      .references(() => routines.id, { onDelete: 'cascade' }),
    untilWeek: text('until_week').notNull(), // ISO Monday, exclusive
    habitDefinitionId: integer('habit_definition_id').notNull(),
  },
  (t) => [primaryKey({ columns: [t.routineId, t.untilWeek, t.habitDefinitionId] })],
);
