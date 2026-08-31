import { describe, expect, it } from 'vitest';

import {
  absoluteUrl, discountPercent, initials, paginationRange, slugify, truncate,
} from '@/lib/utils';
import { formatMoney, formatMoneyCompact, type CurrencyConfig } from '@/lib/config/currency';
import { can, canAny } from '@/lib/auth/permissions';

const bdt: CurrencyConfig = {
  code: 'BDT',
  symbol: '৳',
  locale: 'en-BD',
  position: 'prefix',
  decimals: 0,
};

describe('slugify', () => {
  it('produces url-safe slugs', () => {
    expect(slugify('Aurora Over-Ear Headphones')).toBe('aurora-over-ear-headphones');
    expect(slugify('  Multiple   spaces  ')).toBe('multiple-spaces');
    expect(slugify('Symbols!@#$%^&*()')).toBe('symbols');
  });

  it('strips diacritics rather than dropping the letter', () => {
    expect(slugify('Café Crème')).toBe('cafe-creme');
  });

  it('never emits leading, trailing or doubled hyphens', () => {
    const slug = slugify('---Hello---World---');
    expect(slug).toBe('hello-world');
    expect(slug.startsWith('-')).toBe(false);
    expect(slug.endsWith('-')).toBe(false);
    expect(slug.includes('--')).toBe(false);
  });

  it('caps length so it cannot overflow the database column', () => {
    expect(slugify('x'.repeat(200)).length).toBeLessThanOrEqual(80);
  });
});

describe('discountPercent', () => {
  it('computes a rounded percentage', () => {
    expect(discountPercent(12500, 15900)).toBe(21);
    expect(discountPercent(50, 100)).toBe(50);
  });

  it('returns null when there is no genuine discount', () => {
    expect(discountPercent(100, null)).toBeNull();
    expect(discountPercent(100, 100)).toBeNull();
    expect(discountPercent(100, 90)).toBeNull();
  });
});

describe('formatMoney', () => {
  it('prefixes the configured symbol and groups thousands', () => {
    expect(formatMoney(12500, bdt)).toContain('৳');
    expect(formatMoney(12500, bdt)).toContain('12,500');
  });

  it('handles null, undefined and non-finite input without throwing', () => {
    expect(formatMoney(null, bdt)).toBe('৳0');
    expect(formatMoney(undefined, bdt)).toBe('৳0');
    expect(formatMoney(Number.NaN, bdt)).toBe('৳0');
  });

  it('accepts the string amounts Postgres numerics arrive as', () => {
    expect(formatMoney('12500.00', bdt)).toContain('12,500');
  });

  it('respects a suffix position and decimal places', () => {
    const euro: CurrencyConfig = { code: 'EUR', symbol: '€', locale: 'de-DE', position: 'suffix', decimals: 2 };
    expect(formatMoney(1234.5, euro).endsWith('€')).toBe(true);
  });

  it('compacts large numbers for dashboard tiles', () => {
    expect(formatMoneyCompact(1_200_000, bdt)).toMatch(/1\.2M/);
  });
});

describe('paginationRange', () => {
  it('lists every page when the total is small', () => {
    expect(paginationRange(1, 5)).toEqual([1, 2, 3, 4, 5]);
  });

  it('collapses the middle with ellipses on long ranges', () => {
    const range = paginationRange(10, 20);
    expect(range[0]).toBe(1);
    expect(range.at(-1)).toBe(20);
    expect(range).toContain('…');
    expect(range).toContain(10);
  });

  it('does not put an ellipsis directly after page one when near the start', () => {
    expect(paginationRange(2, 20).slice(0, 3)).toEqual([1, 2, 3]);
  });
});

describe('initials', () => {
  it('takes at most two initials', () => {
    expect(initials('Ayesha Siddiqua')).toBe('AS');
    expect(initials('Mohammad Imran Hossain Khan')).toBe('MI');
    expect(initials('Cher')).toBe('C');
  });

  it('degrades gracefully with no name', () => {
    expect(initials(null)).toBe('?');
    expect(initials('')).toBe('?');
  });
});

describe('truncate', () => {
  it('leaves short strings alone and ellipsises long ones', () => {
    expect(truncate('short', 10)).toBe('short');
    expect(truncate('a'.repeat(20), 10)).toHaveLength(10);
  });
});

describe('absoluteUrl', () => {
  it('always produces a single slash between origin and path', () => {
    expect(absoluteUrl('/products')).toMatch(/^https?:\/\/[^/]+\/products$/);
    expect(absoluteUrl('products')).toMatch(/^https?:\/\/[^/]+\/products$/);
  });
});

describe('permission checks', () => {
  it('grants a super admin everything without an explicit list', () => {
    expect(can('super_admin', [], 'settings.write')).toBe(true);
    expect(can('super_admin', undefined, 'audit_logs.read')).toBe(true);
  });

  it('grants an admin only what is in their list', () => {
    expect(can('admin', ['users.read'], 'users.read')).toBe(true);
    expect(can('admin', ['users.read'], 'users.write')).toBe(false);
    expect(can('admin', [], 'users.read')).toBe(false);
  });

  it('never grants anything to a vendor or customer', () => {
    expect(can('vendor', ['settings.write'], 'settings.write')).toBe(false);
    expect(can('customer', ['settings.write'], 'settings.write')).toBe(false);
    expect(can(undefined, ['settings.write'], 'settings.write')).toBe(false);
  });

  it('canAny requires at least one match', () => {
    expect(canAny('admin', ['orders.read'], ['orders.read', 'orders.write'])).toBe(true);
    expect(canAny('admin', ['users.read'], ['orders.read', 'orders.write'])).toBe(false);
  });
});
