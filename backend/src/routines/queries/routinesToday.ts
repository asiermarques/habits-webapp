// READ MODEL — today's completion of each Routine is never stored: it is derived
// from Entries on every read (BR-002). The Accrual Window plays no part here.
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { RoutineToday } from '@habitsapp/shared';
import { db } from '../../shared/db/index.js';
import { entries, routineHabits, routines } from '../../shared/db/schema.js';

export function listRoutinesToday(userId: number, today: string): RoutineToday[] {
  const rows = db
    .select()
    .from(routines)
    .where(eq(routines.userId, userId))
    .orderBy(asc(routines.id))
    .all();
  if (rows.length === 0) return [];

  const members = db
    .select()
    .from(routineHabits)
    .where(inArray(routineHabits.routineId, rows.map((r) => r.id)))
    .orderBy(asc(routineHabits.position))
    .all();
  const countToday = new Map<number, number>();
  for (const e of db
    .select({ id: entries.habitDefinitionId })
    .from(entries)
    .where(and(eq(entries.userId, userId), eq(entries.date, today)))
    .all()) {
    countToday.set(e.id, (countToday.get(e.id) ?? 0) + 1);
  }
  const loggedToday = { has: (id: number) => (countToday.get(id) ?? 0) > 0 };

  return rows.map((r) => {
    const ids = members.filter((m) => m.routineId === r.id).map((m) => m.habitDefinitionId);
    const done = ids.filter((id) => loggedToday.has(id));
    const missing = ids.filter((id) => !loggedToday.has(id));
    const counts = Object.fromEntries(ids.map((id) => [id, countToday.get(id) ?? 0]));
    return { routineId: r.id, name: r.name, complete: missing.length === 0, done, missing, counts };
  });
}
