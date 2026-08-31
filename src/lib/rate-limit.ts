import 'server-only';

/**
 * Sliding-window rate limiter.
 *
 * In-memory, so it is per-instance. That is enough to blunt credential
 * stuffing and accidental double-submits on a single-region deployment, and
 * the interface is intentionally the same shape as Upstash Ratelimit so a
 * multi-instance deployment can swap the store without touching call sites.
 */
interface Bucket {
  hits: number[];
}

const buckets = new Map<string, Bucket>();
let lastSweep = Date.now();

function sweep(windowMs: number) {
  const now = Date.now();
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [key, bucket] of buckets) {
    bucket.hits = bucket.hits.filter((t) => now - t < windowMs);
    if (bucket.hits.length === 0) buckets.delete(key);
  }
}

export interface RateLimitResult {
  success: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function rateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  sweep(windowMs);
  const now = Date.now();
  const bucket = buckets.get(key) ?? { hits: [] };
  bucket.hits = bucket.hits.filter((t) => now - t < windowMs);

  if (bucket.hits.length >= limit) {
    buckets.set(key, bucket);
    const oldest = bucket.hits[0] ?? now;
    return {
      success: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000)),
    };
  }

  bucket.hits.push(now);
  buckets.set(key, bucket);
  return { success: true, remaining: limit - bucket.hits.length, retryAfterSeconds: 0 };
}

/** Named policies so limits live in one place. */
export const limits = {
  login: (id: string) => rateLimit(`login:${id}`, 8, 5 * 60_000),
  register: (id: string) => rateLimit(`register:${id}`, 5, 60 * 60_000),
  passwordReset: (id: string) => rateLimit(`reset:${id}`, 4, 30 * 60_000),
  checkout: (id: string) => rateLimit(`checkout:${id}`, 10, 5 * 60_000),
  coupon: (id: string) => rateLimit(`coupon:${id}`, 20, 5 * 60_000),
  review: (id: string) => rateLimit(`review:${id}`, 10, 60 * 60_000),
  upload: (id: string) => rateLimit(`upload:${id}`, 60, 10 * 60_000),
  adminAction: (id: string) => rateLimit(`admin:${id}`, 120, 60_000),
  contact: (id: string) => rateLimit(`contact:${id}`, 5, 60 * 60_000),
} as const;

export function rateLimitMessage(result: RateLimitResult): string {
  const mins = Math.ceil(result.retryAfterSeconds / 60);
  return mins > 1
    ? `Too many attempts. Try again in about ${mins} minutes.`
    : `Too many attempts. Try again in ${result.retryAfterSeconds} seconds.`;
}
