import { z } from 'zod';

/** Shared primitives so validation rules stay consistent across the app. */

export const uuid = z.uuid({ message: 'Invalid identifier.' });

export const email = z
  .string()
  .trim()
  .min(1, 'Email is required.')
  .max(254, 'Email is too long.')
  .email('Enter a valid email address.')
  .transform((v) => v.toLowerCase());

/**
 * Deliberately length- and character-class-based rather than a dictionary
 * check: Supabase Auth enforces its own minimum, and this adds a sensible
 * floor without frustrating people using a password manager.
 */
export const password = z
  .string()
  .min(8, 'Use at least 8 characters.')
  .max(72, 'Passwords are limited to 72 characters.')
  .refine((v) => /[a-z]/i.test(v), 'Include at least one letter.')
  .refine((v) => /\d/.test(v), 'Include at least one number.');

export const phone = z
  .string()
  .trim()
  .min(6, 'Enter a valid phone number.')
  .max(32, 'Phone number is too long.')
  .regex(/^[+()\d\s-]+$/, 'Phone numbers can only contain digits, spaces, + ( ) and -.');

export const slug = z
  .string()
  .trim()
  .min(2, 'Too short.')
  .max(80, 'Too long.')
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and hyphens only.');

export const money = z
  .coerce.number({ message: 'Enter a valid amount.' })
  .min(0, 'Cannot be negative.')
  .max(99_999_999, 'That amount is too large.')
  .refine((v) => Number.isFinite(v), 'Enter a valid amount.');

export const quantity = z.coerce
  .number({ message: 'Enter a valid quantity.' })
  .int('Whole numbers only.')
  .min(1, 'At least 1.')
  .max(999, 'At most 999.');

export const stock = z.coerce
  .number({ message: 'Enter a valid stock level.' })
  .int('Whole numbers only.')
  .min(0, 'Cannot be negative.')
  .max(1_000_000, 'That is too large.');

export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep this under ${max} characters.`)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : null));

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(60).default(20),
});

export type Pagination = z.infer<typeof paginationSchema>;

/** Flatten Zod issues into the shape our server actions return. */
export function fieldErrors(error: z.ZodError): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_form';
    (out[key] ??= []).push(issue.message);
  }
  return out;
}
