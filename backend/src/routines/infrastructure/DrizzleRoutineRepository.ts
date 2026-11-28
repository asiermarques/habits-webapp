import { and, asc, eq, inArray } from 'drizzle-orm';
import { db } from '../../shared/db/index.js';
import {
  routineHabits,
  routineMembershipHistory,
  routines,
  type DbRoutine,
} from '../../shared/db/schema.js';
import { weekStartOf } from '@habitsapp/shared/pot';
import { bumpDataVersion, userScope, type Tx } from '../../shared/db/dataVersion.js';
import { assertOwner, assertValidMembers, MIN_ROUTINE_HABITS, type Routine } from '../domain/Routine.js';
import { RoutineNotFoundError } from '../domain/errors.js';
import type { HabitLookup, RoutineRepository } from '../domain/RoutineRepository.js';
import type { RoutineRewardsPort } from './RewardsPort.js';
import type { HabitRoutinesPort } from '../../habit-definitions/infrastructure/RoutinesPort.js';

type Client = typeof db | Tx;

function memberIds(client: Client, routineIds: number[]): Map<number, number[]> {
  const byRoutine = new Map<number, number[]>();
  if (routineIds.length === 0) return byRoutine;
  const rows = client
    .select()
    .from(routineHabits)
    .where(inArray(routineHabits.routineId, routineIds))
    .orderBy(asc(routineHabits.position))
    .all();
  for (const r of rows) {
    const list = byRoutine.get(r.routineId) ?? [];
    list.push(r.habitDefinitionId);
    byRoutine.set(r.routineId, list);
  }
  return byRoutine;
}

function serverToday(): string {
  return new Date().toISOString().slice(0, 10);
}

function toRoutine(row: DbRoutine, ids: number[]): Routine {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    habitDefinitionIds: ids,
    createdAt: row.createdAt,
  };
}

export class DrizzleRoutineRepository implements RoutineRepository, HabitRoutinesPort {
  constructor(
    private readonly habits: HabitLookup,
    private readonly rewards?: RoutineRewardsPort,
  ) {}

  findById(id: number): Routine | undefined {
    const row = db.select().from(routines).where(eq(routines.id, id)).get();
    return row ? toRoutine(row, memberIds(db, [id]).get(id) ?? []) : undefined;
  }

  routineIdsContainingAny(habitIds: readonly number[]): number[] {
    if (habitIds.length === 0) return [];
    const rows = db
      .select({ id: routineHabits.routineId })
      .from(routineHabits)
      .where(inArray(routineHabits.habitDefinitionId, [...habitIds]))
      .all();
    return [...new Set(rows.map((r) => r.id))];
  }

  listByUser(userId: number): Routine[] {
    const rows = db
      .select()
      .from(routines)
      .where(eq(routines.userId, userId))
      .orderBy(asc(routines.id))
      .all();
    const members = memberIds(db, rows.map((r) => r.id));
    return rows.map((r) => toRoutine(r, members.get(r.id) ?? []));
  }

  insert(input: { userId: number; name: string; habitDefinitionIds: number[] }): Routine {
    return db.transaction((tx) => {
      const ids = assertValidMembers(input.userId, input.habitDefinitionIds, (id) =>
        this.habits.findById(id),
      );
      const row = tx
        .insert(routines)
        .values({ userId: input.userId, name: input.name })
        .returning()
        .get();
      this.writeMembers(tx, row.id, ids);
      bumpDataVersion(tx, userScope(input.userId));
      return toRoutine(row, ids);
    });
  }

  update(
    id: number,
    userId: number,
    patch: { name?: string; habitDefinitionIds?: number[]; today?: string },
  ): Routine {
    return db.transaction((tx) => {
      const row = this.loadOwned(tx, id, userId);
      const current = memberIds(tx, [id]).get(id) ?? [];
      const ids =
        patch.habitDefinitionIds === undefined
          ? current
          : assertValidMembers(userId, patch.habitDefinitionIds, (hid) => this.habits.findById(hid));

      const updated =
        patch.name === undefined
          ? row
          : tx.update(routines).set({ name: patch.name }).where(eq(routines.id, id)).returning().get();
      if (patch.habitDefinitionIds !== undefined) {
        const added = ids.filter((hid) => !current.includes(hid));
        this.rewards?.assertCanAddHabits(tx, { id }, added);
        this.recordMembership(tx, id, current, ids, patch.today ?? serverToday());
        this.writeMembers(tx, id, ids);
      }
      bumpDataVersion(tx, userScope(userId));
      return toRoutine(updated, ids);
    });
  }

  delete(id: number, userId: number): void {
    db.transaction((tx) => {
      const row = this.loadOwned(tx, id, userId);
      // BR-007: its active Reward is abandoned in the same change.
      this.rewards?.abandonActiveRewardOfRoutine(tx, { id, userId, name: row.name });
      tx.delete(routines).where(eq(routines.id, id)).run();
      bumpDataVersion(tx, userScope(userId));
    });
  }

  // Called by the habit-definitions adapter inside its own transaction when a
  // habit is deleted or can no longer be a member (BR-006). It does not bump the
  // data version: the habit write that called it bumps the same scope.
  removeHabitFromRoutines(tx: Tx, habit: { id: number; userId: number }): void {
    const memberOf = tx
      .select({ routineId: routineHabits.routineId })
      .from(routineHabits)
      .innerJoin(routines, eq(routines.id, routineHabits.routineId))
      .where(and(eq(routineHabits.habitDefinitionId, habit.id), eq(routines.userId, habit.userId)))
      .all()
      .map((r) => r.routineId);
    if (memberOf.length === 0) return;

    const before = memberIds(tx, memberOf);
    const today = serverToday();
    for (const routineId of memberOf) {
      const old = before.get(routineId) ?? [];
      const remaining = old.filter((id) => id !== habit.id);
      // BR-005/BR-006: the removal is a membership change like any other.
      this.recordMembership(tx, routineId, old, remaining, today);
      tx.delete(routineHabits)
        .where(
          and(eq(routineHabits.routineId, routineId), eq(routineHabits.habitDefinitionId, habit.id)),
        )
        .run();
      if (remaining.length < MIN_ROUTINE_HABITS) {
        const row = tx.select().from(routines).where(eq(routines.id, routineId)).get()!;
        this.rewards?.abandonActiveRewardOfRoutine(
          tx,
          { id: routineId, userId: row.userId, name: row.name },
          today,
        );
        tx.delete(routines).where(eq(routines.id, routineId)).run();
      }
    }
  }

  // BR-005: remembers the habits a Routine had before a change, keyed by the
  // Monday the change takes effect from, so weeks that already settled keep the
  // habits they were judged with. A second change in the same week keeps the
  // first record: that is the set the earlier weeks were judged with.
  private recordMembership(
    tx: Tx,
    routineId: number,
    before: readonly number[],
    after: readonly number[],
    today: string,
  ): void {
    if (before.length === after.length && before.every((id) => after.includes(id))) return;
    const untilWeek = weekStartOf(today);
    const existing = tx
      .select()
      .from(routineMembershipHistory)
      .where(
        and(
          eq(routineMembershipHistory.routineId, routineId),
          eq(routineMembershipHistory.untilWeek, untilWeek),
        ),
      )
      .get();
    if (existing || before.length === 0) return;
    tx.insert(routineMembershipHistory)
      .values(before.map((habitDefinitionId) => ({ routineId, untilWeek, habitDefinitionId })))
      .run();
  }

  private writeMembers(tx: Tx, routineId: number, ids: number[]): void {
    tx.delete(routineHabits).where(eq(routineHabits.routineId, routineId)).run();
    tx.insert(routineHabits)
      .values(ids.map((habitDefinitionId, position) => ({ routineId, habitDefinitionId, position })))
      .run();
  }

  private loadOwned(tx: Tx, id: number, userId: number): DbRoutine {
    const row = tx.select().from(routines).where(eq(routines.id, id)).get();
    if (!row) throw new RoutineNotFoundError(id);
    assertOwner(row, userId);
    return row;
  }
}
