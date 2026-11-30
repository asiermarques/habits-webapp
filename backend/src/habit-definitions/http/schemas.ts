import { z } from 'zod';
import { requiredError } from '../../shared/middleware/validate.js';
import { ISO_DATE_RE } from '../../shared/domain/value-objects/IsoDate.js';

const MAX_NAME_LENGTH = 100;

export const listQuerySchema = z.object({
  userId: z.coerce.number({ error: 'userId is required' }).int(),
});

export const createHabitDefinitionSchema = z.object({
  userId: z.number({ error: requiredError('userId is required') }).int(),
  name: z
    .string()
    .trim()
    .min(1, 'name is required')
    .max(MAX_NAME_LENGTH, `name must be ${MAX_NAME_LENGTH} characters or fewer`),
  type: z.enum(['workout', 'writing', 'custom'], {
    error: 'type must be one of: workout, writing, custom',
  }),
  positive: z.boolean().optional(),
  color: z.string().optional(),
});

export const updateHabitDefinitionSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'name cannot be empty')
    .max(MAX_NAME_LENGTH, `name must be ${MAX_NAME_LENGTH} characters or fewer`)
    .optional(),
  type: z
    .enum(['workout', 'writing', 'custom'], {
      error: 'type must be one of: workout, writing, custom',
    })
    .optional(),
  positive: z.boolean().optional(),
  color: z.string().optional(),
});

// Pause and resume are dated with the User's local day (BR-001).
export const pauseHabitDefinitionSchema = z.object({
  userId: z.number({ error: requiredError('userId is required') }).int(),
  today: z.string().regex(ISO_DATE_RE, 'today must be YYYY-MM-DD'),
});
