// READ MODEL — heatmap query.
import { and, eq, gte, isNull, lte } from 'drizzle-orm';
import { db } from '../../shared/db/index.js';
import { entries, entryCustomData, entryWorkoutData, habitDefinitions, habitPauses } from '../../shared/db/schema.js';
import type { HabitHeatmap, HeatmapDay, HeatmapMetrics } from '@habitsapp/shared';
import { REP_COUNT_SQL } from './sql-fragments.js';
import { heatmapRange, isoToday } from './date-utils.js';

export type RangeInput = {
  userId: number;
  today?: string;
};

type Group = 'main' | 'archived' | 'paused';

export function getHeatmapMetrics({ userId, today }: RangeInput): HeatmapMetrics {
  const anchor = today ?? isoToday();
  const { rangeStart, rangeEnd } = heatmapRange(anchor);

  const rows = db
    .select({
      habitDefinitionId: entries.habitDefinitionId,
      date: entries.date,
      count: REP_COUNT_SQL,
    })
    .from(entries)
    .leftJoin(entryWorkoutData, eq(entryWorkoutData.entryId, entries.id))
    .leftJoin(entryCustomData, eq(entryCustomData.entryId, entries.id))
    .where(and(eq(entries.userId, userId), gte(entries.date, rangeStart), lte(entries.date, rangeEnd)))
    .groupBy(entries.habitDefinitionId, entries.date)
    .all();

  const defs = db
    .select({ id: habitDefinitions.id, archivedAt: habitDefinitions.archivedAt })
    .from(habitDefinitions)
    .where(eq(habitDefinitions.userId, userId))
    .all();

  const pausedNow = new Set(
    db
      .select({ id: habitPauses.habitDefinitionId })
      .from(habitPauses)
      .where(isNull(habitPauses.resumedOn))
      .all()
      .map((p) => p.id),
  );
  // Where a habit's heatmap goes. An Archived Habit is under Archived even if it
  // was archived during a pause: archiving is final.
  const groupOf = (d: { id: number; archivedAt: string | null }): Group =>
    d.archivedAt !== null ? 'archived' : pausedNow.has(d.id) ? 'paused' : 'main';

  const byDef = new Map<number, HeatmapDay[]>();
  for (const def of defs) byDef.set(def.id, []);

  for (const r of rows) {
    const list = byDef.get(r.habitDefinitionId);
    if (list) list.push({ date: r.date, count: Number(r.count) });
  }

  const toHeatmap = (group: Group): HabitHeatmap[] => {
    const habits: HabitHeatmap[] = defs
      .filter((d) => groupOf(d) === group)
      .map((d) => {
        const days = byDef.get(d.id)!;
        days.sort((a, b) => a.date.localeCompare(b.date));
        return { habitDefinitionId: d.id, days };
      });
    // Most recently active first; habits with no entries sink to the bottom;
    // ties break by id for stability.
    habits.sort((a, b) => {
      const aLatest = a.days.length ? a.days[a.days.length - 1].date : '';
      const bLatest = b.days.length ? b.days[b.days.length - 1].date : '';
      if (aLatest !== bLatest) return bLatest.localeCompare(aLatest);
      return a.habitDefinitionId - b.habitDefinitionId;
    });
    return habits;
  };

  // Archived and Paused Habits are returned apart so the main view can ignore
  // them while their sections keep the same range, ordering and counting.
  return {
    rangeStart,
    rangeEnd,
    habits: toHeatmap('main'),
    archivedHabits: toHeatmap('archived'),
    pausedHabits: toHeatmap('paused'),
  };
}
