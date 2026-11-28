import { z } from 'zod';
import { requiredError } from '../../shared/middleware/validate.js';
import { ISO_DATE_RE } from '../../shared/domain/value-objects/IsoDate.js';

const MAX_NAME_LENGTH = 100;

export const listRewardsQuerySchema = z.object({
  userId: z.coerce.number({ error: 'userId is required' }).int(),
  // The User's local day, which the Pot is windowed against (as metrics are,
  // ADR 0002). Defaults to the server's UTC day.
  today: z
    .string()
    .regex(ISO_DATE_RE, 'today must be YYYY-MM-DD')
    .optional()
    .transform((v) => v ?? new Date().toISOString().slice(0, 10)),
});

const userIdField = z.number({ error: requiredError('userId is required') }).int();
// A Reward is created on exactly one of a habit or a Routine.
const habitField = z.number().int().optional();
const routineField = z.number().int().optional();
const exactlyOneTarget = (v: { habitDefinitionId?: number; routineId?: number }) =>
  (v.habitDefinitionId === undefined) !== (v.routineId === undefined);
const targetMessage = 'give exactly one of habitDefinitionId and routineId';
const tariffField = z
  .number({ error: requiredError('tariff is required') })
  .positive('tariff must be greater than 0');
const startDateField = z
  .string({ error: requiredError('startDate is required') })
  .regex(ISO_DATE_RE, 'startDate must be YYYY-MM-DD');

// `kind` discriminates the two Reward kinds. It defaults to 'priced' so callers
// that predate the Continuous Reward keep working.
export const createRewardSchema = z.preprocess(
  (body) =>
    typeof body === 'object' && body !== null && !('kind' in body) ? { ...body, kind: 'priced' } : body,
  z.discriminatedUnion('kind', [
    z.object({
      kind: z.literal('priced'),
      userId: userIdField,
      habitDefinitionId: habitField,
      routineId: routineField,
      name: z
        .string({ error: requiredError('name is required') })
        .trim()
        .min(1, 'name is required')
        .max(MAX_NAME_LENGTH, `name must be ${MAX_NAME_LENGTH} characters or fewer`),
      price: z
        .number({ error: requiredError('price is required') })
        .positive('price must be greater than 0'),
      tariff: tariffField,
      startDate: startDateField,
    }),
    z.object({
      kind: z.literal('continuous'),
      userId: userIdField,
      habitDefinitionId: habitField,
      routineId: routineField,
      tariff: tariffField,
      startDate: startDateField,
    }),
  ]).refine(exactlyOneTarget, { message: targetMessage }),
);

export const historyQuerySchema = z.object({
  userId: z.coerce.number({ error: 'userId is required' }).int(),
  // Only used for Rewards closed before their closing day was recorded.
  today: z
    .string()
    .regex(ISO_DATE_RE, 'today must be YYYY-MM-DD')
    .optional()
    .transform((v) => v ?? new Date().toISOString().slice(0, 10)),
});

export const settleRewardsSchema = z.object({
  userId: z.number({ error: requiredError('userId is required') }).int(),
  today: z
    .string({ error: requiredError('today is required') })
    .regex(ISO_DATE_RE, 'today must be YYYY-MM-DD'),
});

const todaySchema = z
  .string({ error: requiredError('today is required') })
  .regex(ISO_DATE_RE, 'today must be YYYY-MM-DD');

export const updateRewardSchema = z.object({
  userId: z.number({ error: requiredError('userId is required') }).int(),
  today: todaySchema,
  name: z
    .string()
    .trim()
    .min(1, 'name cannot be empty')
    .max(MAX_NAME_LENGTH, `name must be ${MAX_NAME_LENGTH} characters or fewer`)
    .optional(),
  price: z.number().positive('price must be greater than 0').optional(),
  tariff: z.number().positive('tariff must be greater than 0').optional(),
});

export const abandonRewardSchema = z.object({
  userId: z.number({ error: requiredError('userId is required') }).int(),
  today: todaySchema,
});

export const markTransferSchema = z.object({
  userId: z.number({ error: requiredError('userId is required') }).int(),
  weekStart: z
    .string({ error: requiredError('weekStart is required') })
    .regex(ISO_DATE_RE, 'weekStart must be YYYY-MM-DD'),
  today: todaySchema,
});

export const switchToContinuousSchema = z.object({
  userId: z.number({ error: requiredError('userId is required') }).int(),
  today: todaySchema,
  tariff: tariffField,
});
