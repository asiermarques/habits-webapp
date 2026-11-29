// READ MODEL — shared SQL expression used across all metrics queries.
import { sql } from 'drizzle-orm';
import { entries, entryWorkoutData, entryCustomData } from '../../shared/db/schema.js';

// Counts "times the habit was done" rather than "entries logged":
// workout/custom entries contribute their repetitions field (`number`) when
// present, every other case counts as 1.
export const REP_COUNT_SQL = sql<number>`SUM(COALESCE(${entryWorkoutData.number}, ${entryCustomData.number}, 1))`;

// Excludes Entries of Archived Habits from the main metrics: they live in their
// own Archived section and must not skew the current numbers.
export const NOT_ARCHIVED_SQL = sql`${entries.habitDefinitionId} NOT IN (SELECT id FROM habit_definitions WHERE archived_at IS NOT NULL)`;
