import { z } from 'zod';

export const versionQuerySchema = z.object({
  userId: z.coerce.number({ error: 'userId is required' }).int(),
});
