import type { HabitDefinition } from './HabitDefinition.js';
import type { HabitType } from './HabitType.js';
import type { HabitPatch } from './HabitDefinition.js';

export type InsertInput = {
  userId: number;
  name: string;
  type: HabitType;
  positive?: boolean;
  // Optional explicit color, used when restoring a backup so the original
  // palette survives the round-trip. When omitted, a color is auto-assigned.
  color?: string;
};

export interface HabitDefinitionRepository {
  listByUser(userId: number): HabitDefinition[];
  findById(id: number): HabitDefinition | undefined;
  insert(input: InsertInput): HabitDefinition;
  update(id: number, patch: HabitPatch): HabitDefinition;
  // Retires a habit that has Entries: keeps them, takes the habit out of every
  // active surface. Same side effects as delete, minus removing the Entries.
  archive(id: number): HabitDefinition;
  // Starts a pause on `today` (the User's local day): the habit leaves every
  // Routine and accepts no new Entry until it is resumed. Owner only.
  pause(id: number, userId: number, today: string): HabitDefinition;
  // Ends the open pause on `today`. Routine membership is left untouched.
  resume(id: number, userId: number, today: string): HabitDefinition;
  delete(id: number): void;
  countPositiveByUser(userId: number): number;
  seedFor(userId: number): void;
}
