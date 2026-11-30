import { z } from 'zod';
import { requiredError } from '../../shared/middleware/validate.js';
import { ISO_DATE_RE } from '../../shared/domain/value-objects/IsoDate.js';
import { BACKUP_VERSION } from '@habitsapp/shared';
import { resolveDefinitionIndex } from '../resolveDefinition.js';

export const exportQuerySchema = z.object({
  userId: z.coerce.number({ error: 'userId is required' }).int(),
});

const backupHabitSchema = z.object({
  name: z.string().min(1, 'habit name is required'),
  type: z.enum(['workout', 'writing', 'custom']),
  positive: z.boolean(),
  color: z.string().min(1),
  key: z.string().min(1).optional(),
  archived: z.boolean().optional(),
  paused: z.boolean().optional(),
});

const backupEntrySchema = z.object({
  habitName: z.string().min(1),
  habitKey: z.string().min(1).optional(),
  date: z.string().regex(ISO_DATE_RE, 'date must be YYYY-MM-DD'),
  data: z.looseObject({}),
});

// Validates the whole bundle up-front so import never half-applies on a bad row.
// Cross-references each entry's data against its definition's type — the same
// invariants entries/domain enforces, duplicated here to avoid a cross-slice
// domain import.
export const importBodySchema = z
  .object({
    userId: z.number({ error: requiredError('userId is required') }).int(),
    version: z.number().int(),
    exportedAt: z.string().optional(),
    habitDefinitions: z.array(backupHabitSchema),
    entries: z.array(backupEntrySchema),
  })
  .superRefine((bundle, ctx) => {
    if (bundle.version !== BACKUP_VERSION) {
      ctx.addIssue({
        code: 'custom',
        message: `unsupported backup version ${bundle.version} (expected ${BACKUP_VERSION})`,
        path: ['version'],
      });
    }

    // A name may repeat only across states (one active, one archived); keys, when
    // given, must be unique.
    const seen = new Set<string>();
    const keys = new Set<string>();
    bundle.habitDefinitions.forEach((d, i) => {
      const id = `${d.name}\u0000${d.archived ? 'archived' : 'active'}`;
      if (seen.has(id)) {
        ctx.addIssue({
          code: 'custom',
          message: 'duplicate habit definition names in backup',
          path: ['habitDefinitions', i, 'name'],
        });
      }
      seen.add(id);
      if (d.key !== undefined) {
        if (keys.has(d.key)) {
          ctx.addIssue({
            code: 'custom',
            message: `duplicate habit key "${d.key}" in backup`,
            path: ['habitDefinitions', i, 'key'],
          });
        }
        keys.add(d.key);
      }
    });

    const withEntries = new Set<number>();
    bundle.entries.forEach((entry, i) => {
      const defIndex = resolveDefinitionIndex(bundle.habitDefinitions, entry);
      const type = bundle.habitDefinitions[defIndex]?.type;
      if (defIndex === -1 || !type) {
        ctx.addIssue({
          code: 'custom',
          message:
            entry.habitKey !== undefined
              ? `entry references unknown habit key "${entry.habitKey}"`
              : `entry references unknown habit "${entry.habitName}"`,
          path: ['entries', i, entry.habitKey !== undefined ? 'habitKey' : 'habitName'],
        });
        return;
      }
      withEntries.add(defIndex);
      const data = entry.data as Record<string, unknown>;
      if (type === 'workout' && (typeof data.duration !== 'number' || data.duration <= 0)) {
        ctx.addIssue({
          code: 'custom',
          message: 'workout entries require a positive `duration`',
          path: ['entries', i, 'data', 'duration'],
        });
      }
      if (type === 'writing' && (typeof data.words !== 'number' || data.words < 0)) {
        ctx.addIssue({
          code: 'custom',
          message: 'writing entries require a non-negative `words`',
          path: ['entries', i, 'data', 'words'],
        });
      }
    });

    // Archiving only exists for a habit that has Entries to keep.
    bundle.habitDefinitions.forEach((d, i) => {
      if (d.archived && !withEntries.has(i)) {
        ctx.addIssue({
          code: 'custom',
          message: `archived habit "${d.name}" has no entries`,
          path: ['habitDefinitions', i, 'archived'],
        });
      }
    });
  });
