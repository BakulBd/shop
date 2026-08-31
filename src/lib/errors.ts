import { PostgrestError } from '@supabase/supabase-js';

/**
 * Turns anything thrown by Supabase, Postgres or our own RPCs into a message
 * that is safe to show a user.
 *
 * Raw database errors leak schema details (table names, constraint names,
 * column types) and are useless to a shopper, so they never reach the UI. The
 * full error is logged server-side instead.
 */

const CODE_MESSAGES: Record<string, string> = {
  '23505': 'That already exists. Try a different value.',
  '23503': 'This item is still referenced elsewhere and cannot be removed.',
  '23514': 'Some of the values provided are not allowed.',
  '23502': 'A required field is missing.',
  '22001': 'One of the values is too long.',
  '22023': 'That request is not valid.',
  '42501': 'You do not have permission to do that.',
  '42P01': 'Something is misconfigured on our side. Please try again later.',
  P0001: 'That action could not be completed.',
  P0002: 'We could not find what you were looking for.',
  '28000': 'Please sign in and try again.',
  PGRST116: 'We could not find what you were looking for.',
  PGRST301: 'Your session expired. Please sign in again.',
};

/** Messages raised deliberately by our own RPCs — safe to surface verbatim. */
const SAFE_PREFIXES = [
  'You ', 'Your ', 'Please ', 'Only ', 'Cannot ', 'Orders ', 'Minimum ',
  'Quantity ', 'This ', 'That ', 'The ', 'Someone ', 'A rejection ',
  'Delivery address', 'Unsupported payment', 'Enter ', 'Spend ',
];

export class AppError extends Error {
  constructor(
    message: string,
    readonly code: string = 'app_error',
    readonly status = 400,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

function isPostgrestError(e: unknown): e is PostgrestError {
  return typeof e === 'object' && e !== null && 'code' in e && 'message' in e;
}

export function toUserMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (error instanceof AppError) return error.message;

  if (isPostgrestError(error)) {
    const raw = String(error.message ?? '');
    // Our RPCs raise sentences written for humans; pass those through.
    if (SAFE_PREFIXES.some((p) => raw.startsWith(p))) {
      return raw.replace(/\s*\(SQLSTATE.*\)$/, '');
    }
    const mapped = CODE_MESSAGES[error.code];
    if (mapped) return mapped;
  }

  if (error instanceof Error) {
    if (/fetch failed|network|ECONNREFUSED|ETIMEDOUT/i.test(error.message)) {
      return 'We could not reach the server. Check your connection and try again.';
    }
    if (SAFE_PREFIXES.some((p) => error.message.startsWith(p))) return error.message;
  }

  return fallback;
}

/**
 * Structured server-side logging. Deliberately never logs credentials, tokens
 * or full request bodies.
 */
export function logError(scope: string, error: unknown, meta?: Record<string, unknown>) {
  // Supabase errors are plain objects, not Error instances, so String() would
  // log a useless "[object Object]". Pull the diagnostic fields out explicitly.
  const detail = isPostgrestError(error)
    ? { message: error.message, code: error.code, details: error.details, hint: error.hint }
    : error instanceof Error
      ? { message: error.message, stack: error.stack?.split('\n').slice(0, 3).join(' | ') }
      : { message: typeof error === 'string' ? error : JSON.stringify(error) };

  console.error('[bazario]', JSON.stringify({ scope, ...detail, ...meta }));
}

export type ActionResult<T = undefined> =
  | { ok: true; data: T; message?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

export function actionOk<T>(data: T, message?: string): ActionResult<T> {
  return { ok: true, data, message };
}

export function actionFail(error: string, fieldErrors?: Record<string, string[]>): ActionResult<never> {
  return { ok: false, error, fieldErrors };
}

/** Wraps a server action so a thrown error never reaches the client raw. */
export async function guarded<T>(
  scope: string,
  fn: () => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  try {
    return await fn();
  } catch (error) {
    logError(scope, error);
    return actionFail(toUserMessage(error));
  }
}
