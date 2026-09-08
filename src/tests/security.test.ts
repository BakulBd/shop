import { describe, expect, it } from 'vitest';

import { AppError, toUserMessage } from '@/lib/errors';
import { rateLimit, rateLimitMessage } from '@/lib/rate-limit';
import {
  configuredProviders, getPaymentProvider, paymentMethodsFor, registerPaymentProvider,
} from '@/lib/payments/registry';
import type { PaymentProvider } from '@/lib/payments/types';
import { validateImage, pathFromPublicUrl, BUCKETS } from '@/lib/storage';

describe('error messages never leak internals', () => {
  it('maps Postgres error codes to plain language', () => {
    expect(toUserMessage({ code: '23505', message: 'duplicate key value violates unique constraint "products_slug_key"' }))
      .not.toContain('products_slug_key');
    expect(toUserMessage({ code: '42501', message: 'permission denied for table orders' }))
      .not.toContain('orders');
  });

  it('never echoes a raw SQL error string', () => {
    const raw = 'relation "public.secret_table" does not exist';
    const message = toUserMessage({ code: '42P01', message: raw });
    expect(message).not.toContain('secret_table');
    expect(message).not.toContain('relation');
  });

  it('passes through messages our own RPCs raise for humans', () => {
    expect(toUserMessage({ code: 'P0001', message: 'Only 3 left of "Aurora Headphones".' }))
      .toBe('Only 3 left of "Aurora Headphones".');
    expect(toUserMessage({ code: 'P0001', message: 'You have already used this coupon.' }))
      .toBe('You have already used this coupon.');
  });

  it('strips the SQLSTATE suffix Postgres appends', () => {
    expect(toUserMessage({ code: 'P0001', message: 'Your cart is empty. (SQLSTATE P0002)' }))
      .toBe('Your cart is empty.');
  });

  it('recognises network failures', () => {
    expect(toUserMessage(new Error('fetch failed'))).toMatch(/connection/i);
  });

  it('falls back to a generic message for anything unrecognised', () => {
    const message = toUserMessage(new Error('TypeError: cannot read property x of undefined at line 42'));
    expect(message).toBe('Something went wrong. Please try again.');
  });

  it('surfaces AppError messages verbatim', () => {
    expect(toUserMessage(new AppError('That address could not be found.'))).toBe(
      'That address could not be found.',
    );
  });
});

describe('rate limiting', () => {
  it('allows up to the limit then refuses', () => {
    const key = `test-${Math.random()}`;
    for (let i = 0; i < 3; i++) {
      expect(rateLimit(key, 3, 60_000).success).toBe(true);
    }
    const blocked = rateLimit(key, 3, 60_000);
    expect(blocked.success).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('tracks each key independently', () => {
    const a = `a-${Math.random()}`;
    const b = `b-${Math.random()}`;
    rateLimit(a, 1, 60_000);
    expect(rateLimit(a, 1, 60_000).success).toBe(false);
    expect(rateLimit(b, 1, 60_000).success).toBe(true);
  });

  it('produces a human retry message', () => {
    expect(rateLimitMessage({ success: false, remaining: 0, retryAfterSeconds: 30 })).toMatch(/30 seconds/);
    expect(rateLimitMessage({ success: false, remaining: 0, retryAfterSeconds: 600 })).toMatch(/minutes/);
  });
});

describe('payment provider registry', () => {
  it('offers cash on delivery and nothing else until a gateway is configured', () => {
    const options = paymentMethodsFor({ cod_enabled: true, online_enabled: false });
    const enabled = options.filter((m) => m.available);
    expect(enabled).toHaveLength(1);
    expect(enabled[0].id).toBe('cod');
  });

  it('shows an unconfigured gateway disabled, with the reason', () => {
    const options = paymentMethodsFor({ cod_enabled: true, online_enabled: true, provider: 'piprapay' });
    const gateway = options.find((m) => m.id === 'piprapay');
    // Hiding it would leave an administrator guessing why card payment never
    // appeared; the reason has to be on screen.
    expect(gateway).toBeDefined();
    expect(gateway?.available).toBe(false);
    expect(gateway?.unavailableReason).toMatch(/API key|switched off/i);
  });

  it('says so when cash on delivery is switched off', () => {
    const cod = paymentMethodsFor({ cod_enabled: false }).find((m) => m.id === 'cod');
    expect(cod?.available).toBe(false);
    expect(cod?.unavailableReason).toMatch(/switched off/i);
  });

  it('never lists a gateway that was not selected in settings', () => {
    const options = paymentMethodsFor({ online_enabled: true, provider: 'something-else' });
    expect(options.map((m) => m.id)).toEqual(['cod']);
  });

  it('resolves a registered provider and ignores unknown ids', () => {
    expect(getPaymentProvider('piprapay')?.id).toBe('piprapay');
    expect(getPaymentProvider('bitcoin')).toBeUndefined();
  });

  it('reports only providers whose keys are actually present', () => {
    // Neither key is set in the test environment, so nothing is configured —
    // which is exactly the state a fresh deployment starts in.
    expect(configuredProviders().map((p) => p.id)).not.toContain('piprapay');
  });

  it('accepts a new provider without touching checkout', () => {
    const gateway: PaymentProvider = {
      id: 'test-gateway',
      label: 'Test',
      description: 'A gateway registered at runtime.',
      redirects: true,
      isConfigured: () => true,
      async createSession() {
        return { reference: 'ref_1', checkoutUrl: 'https://gateway.test/pay' };
      },
      async verifyWebhook() {
        return { reference: 'ref_1', status: 'paid', amount: 100, raw: {} };
      },
    };
    registerPaymentProvider(gateway);
    expect(getPaymentProvider('test-gateway')?.id).toBe('test-gateway');
    expect(configuredProviders().map((p) => p.id)).toContain('test-gateway');
  });
});

describe('upload validation', () => {
  const file = (type: string, size: number) =>
    ({ type, size, name: `a.${type.split('/')[1]}` }) as File;

  it('rejects non-image types', () => {
    expect(validateImage(file('application/pdf', 1000), BUCKETS.product)).toMatch(/JPG|PNG|WebP/);
    expect(validateImage(file('text/html', 1000), BUCKETS.product)).not.toBeNull();
    expect(validateImage(file('image/svg+xml', 1000), BUCKETS.product)).not.toBeNull();
  });

  it('accepts the allowed raster formats', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp', 'image/avif']) {
      expect(validateImage(file(type, 1000), BUCKETS.product)).toBeNull();
    }
  });

  it('enforces the per-bucket size limit', () => {
    expect(validateImage(file('image/jpeg', 6 * 1024 * 1024), BUCKETS.product)).toMatch(/limit/);
    expect(validateImage(file('image/jpeg', 3 * 1024 * 1024), BUCKETS.avatars)).toMatch(/limit/);
    expect(validateImage(file('image/jpeg', 1 * 1024 * 1024), BUCKETS.avatars)).toBeNull();
  });
});

describe('storage path parsing', () => {
  it('extracts the object path from a public url', () => {
    const url =
      'https://ref.supabase.co/storage/v1/object/public/product-images/shop-1/product-2/img.webp';
    expect(pathFromPublicUrl(url, BUCKETS.product)).toBe('shop-1/product-2/img.webp');
  });

  it('returns null for a url from a different bucket', () => {
    const url = 'https://ref.supabase.co/storage/v1/object/public/avatars/user-1/img.webp';
    expect(pathFromPublicUrl(url, BUCKETS.product)).toBeNull();
  });
});
