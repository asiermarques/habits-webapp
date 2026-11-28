import { z } from 'zod';
import { requiredError } from '../../shared/middleware/validate.js';
import { ISO_DATE_RE } from '../../shared/domain/value-objects/IsoDate.js';

const MAX_NAME_LENGTH = 100;

const userIdField = z.number({ error: requiredError('userId is required') }).int();
const nameField = z
  .string({ error: requiredError('name is required') })
  .trim()
  .min(1, 'name is required')
  .max(MAX_NAME_LENGTH, `name must be ${MAX_NAME_LENGTH} characters or fewer`);
const habitsField = z.array(z.number().int(), {
  error: requiredError('habitDefinitionIds is required'),
});

export const listQuerySchema = z.object({
  userId: z.coerce.number({ error: 'userId is required' }).int(),
});

export const createRoutineSchema = z.object({
  userId: userIdField,
  name: nameField,
  habitDefinitionIds: habitsField,
});

export const updateRoutineSchema = z.object({
  userId: userIdField,
  name: nameField.optional(),
  habitDefinitionIds: habitsField.optional(),
  today: z.string().regex(ISO_DATE_RE, 'today must be YYYY-MM-DD').optional(),
});

export const deleteQuerySchema = listQuerySchema;

// The User's local day (ADR 0002); defaults to the server's UTC day.
export const todayQuerySchema = z.object({
  userId: z.coerce.number({ error: 'userId is required' }).int(),
  today: z
    .string()
    .regex(ISO_DATE_RE, 'today must be YYYY-MM-DD')
    .optional()
    .transform((v) => v ?? new Date().toISOString().slice(0, 10)),
});
