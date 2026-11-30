// READ MODEL — shared SQL expression used across all metrics queries.
import { sql } from 'drizzle-orm';
import { entries, entryWorkoutData, entryCustomData, habitDefinitions } from '../../shared/db/schema.js';

// Counts "times the habit was done" rather than "entries logged":
// workout/custom entries contribute their repetitions field (`number`) when
// present, every other case counts as 1.
export const REP_COUNT_SQL = sql<number>`SUM(COALESCE(${entryWorkoutData.number}, ${entryCustomData.number}, 1))`;

// Excludes Entries of Archived Habits from the main metrics: they live in their
// own Archived section and must not skew the current numbers.
export const NOT_ARCHIVED_SQL = sql`${entries.habitDefinitionId} NOT IN (SELECT id FROM habit_definitions WHERE archived_at IS NOT NULL)`;

// Habits that are paused now (an open pause). Their Entries leave the main
// metrics while paused — they are shown in the Paused section instead — and come
// back, all of them, once the habit is resumed. The Journal weekly chart keeps
// them, since those Entries stay editable there.
const PAUSED_NOW_SQL = sql`SELECT habit_definition_id FROM habit_pauses WHERE resumed_on IS NULL`;

export const NOT_PAUSED_SQL = sql`${entries.habitDefinitionId} NOT IN (${PAUSED_NOW_SQL})`;

export const DEFINITION_NOT_PAUSED_SQL = sql`${habitDefinitions.id} NOT IN (${PAUSED_NOW_SQL})`;
