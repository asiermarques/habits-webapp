import type { Request } from 'express';
import { z } from 'zod';
import { ValidationError } from '../domain/errors/DomainError.js';

export function validateBody<T>(req: Request, schema: z.ZodType<T, unknown>): T {
  // Express 5 leaves req.body undefined when no body was sent (v4 gave {}).
  // Treat it as an empty object so a bodiless request gets the per-field
  // messages ("name is required") rather than a generic type error.
  const result = schema.safeParse(req.body ?? {});
  if (!result.success) {
    const message = result.error.issues.map((e) => e.message).join('; ');
    throw new ValidationError(message);
  }
  return result.data;
}

export function validateQuery<T>(req: Request, schema: z.ZodType<T, unknown>): T {
  const result = schema.safeParse(req.query);
  if (!result.success) {
    const message = result.error.issues.map((e) => e.message).join('; ');
    throw new ValidationError(message);
  }
  return result.data;
}

/**
 * Zod `error` map that only overrides the message when the field is missing,
 * leaving Zod's default message for a present-but-wrong-type value. Zod 4's
 * replacement for v3's `required_error`.
 */
export function requiredError(message: string) {
  return (issue: { input: unknown }) => (issue.input === undefined ? message : undefined);
}
