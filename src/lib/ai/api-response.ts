import 'server-only';

import { NextResponse } from 'next/server';

import { logError } from '@/lib/errors';
import { rateLimit } from '@/lib/rate-limit';
import { siteConfig } from '@/lib/config/site';

/**
 * Shared plumbing for the AI commerce API.
 *
 * Every endpoint under /api/ai is a *public, read-only* view of data an
 * anonymous browser could already see. They exist so an AI agent shopping on
 * someone's behalf gets structured facts instead of scraping HTML — not to
 * expose anything new. There is deliberately no endpoint here that reads a
 * customer, an order, a cart, or a vendor's cost price.
 */

export const AI_API_VERSION = '2027-01';

/** CORS is open because everything served here is already public. */
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
} as const;

export function aiJson(
  data: object,
  { status = 200, cache = 'public, s-maxage=60, stale-while-revalidate=300' } = {},
) {
  return NextResponse.json(
    { api_version: AI_API_VERSION, source: siteConfig.url, ...data },
    { status, headers: { ...CORS, 'Cache-Control': cache } },
  );
}

export function aiError(message: string, status = 400, hint?: string) {
  return NextResponse.json(
    { api_version: AI_API_VERSION, error: message, hint },
    { status, headers: { ...CORS, 'Cache-Control': 'no-store' } },
  );
}

export function aiOptions() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

/**
 * Per-caller throttle. Agents poll far harder than people do, so these
 * endpoints are limited by IP rather than by session.
 */
export function throttle(request: Request, bucket: string, limit = 120): NextResponse | null {
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    'unknown';

  const result = rateLimit(`ai:${bucket}:${ip}`, limit, 60_000);
  if (result.success) return null;

  return NextResponse.json(
    {
      api_version: AI_API_VERSION,
      error: 'Rate limit exceeded.',
      retry_after_seconds: result.retryAfterSeconds,
    },
    {
      status: 429,
      headers: {
        ...CORS,
        'Retry-After': String(result.retryAfterSeconds),
        'Cache-Control': 'no-store',
      },
    },
  );
}

export function handleAiError(scope: string, error: unknown) {
  logError(scope, error);
  return aiError('That request could not be completed.', 500);
}

/** Coerces a query-string number, returning undefined for anything unusable. */
export function num(value: string | null): number | undefined {
  if (value === null || value.trim() === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function bool(value: string | null): boolean | undefined {
  if (value === null) return undefined;
  if (['1', 'true', 'yes'].includes(value.toLowerCase())) return true;
  if (['0', 'false', 'no'].includes(value.toLowerCase())) return false;
  return undefined;
}
