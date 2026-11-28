import { z } from 'zod';
import { requiredError } from '../../shared/middleware/validate.js';
import { ISO_DATE_RE } from '../../shared/domain/value-objects/IsoDate.js';

export const PAGE_SIZE = 15;

const cursorSchema = z
  .string()
  .optional()
  .transform((raw) => {
    if (!raw) return undefined;
    try {
      const decoded = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
      if (
        decoded &&
        typeof decoded.date === 'string' &&
        ISO_DATE_RE.test(decoded.date) &&
        typeof decoded.id === 'number'
      ) {
        return decoded as { date: string; id: number };
      }
    } catch {
      // invalid cursor — treat as absent
    }
    return undefined;
  });

export const listQuerySchema = z.object({
  userId: z.coerce.number({ error: 'userId is required' }).int(),
  habitDefinitionId: z.coerce.number().int().optional(),
  cursor: cursorSchema,
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .transform((v) => v ?? PAGE_SIZE),
});

export const createEntrySchema = z.object({
  habitDefinitionId: z.number({ error: requiredError('habitDefinitionId is required') }).int(),
  userId: z.number({ error: requiredError('userId is required') }).int(),
  date: z
    .string({ error: requiredError('date is required') })
    .regex(ISO_DATE_RE, 'date must be YYYY-MM-DD'),
  data: z.looseObject({}),
  recordedOn: z.string().regex(ISO_DATE_RE, 'recordedOn must be YYYY-MM-DD').optional(),
  // Opaque, client-generated (002-entry-sync-protocol). Optional so a
  // pre-upgrade client's queued backlog still drains keyless.
  idempotencyKey: z.string().optional(),
});

export const updateEntrySchema = z
  .object({
    date: z.string().regex(ISO_DATE_RE, 'date must be YYYY-MM-DD').optional(),
    data: z.looseObject({}).optional(),
    recordedOn: z.string().regex(ISO_DATE_RE, 'recordedOn must be YYYY-MM-DD').optional(),
    idempotencyKey: z.string().optional(),
  })
  .refine((v) => v.date !== undefined || v.data !== undefined, {
    error: 'at least one of date or data must be provided',
  });

// DELETE carries no required body; a pre-upgrade client sends none at all.
export const deleteEntrySchema = z.object({ idempotencyKey: z.string().optional() }).default({});
