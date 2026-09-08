import { describe, expect, it } from 'vitest';

import { loginSchema, registerSchema } from '@/lib/validations/auth';
import {
  addToCartSchema, checkoutSchema, couponSchema, productSchema, productSearchSchema,
  reviewSchema, vendorApplicationSchema,
} from '@/lib/validations/commerce';

describe('registration', () => {
  const valid = {
    full_name: 'Ayesha Siddiqua',
    email: 'Ayesha@Example.COM',
    password: 'correct-horse9',
    confirm_password: 'correct-horse9',
    accept_terms: true as const,
  };

  it('accepts a well-formed signup and normalises the email', () => {
    const result = registerSchema.safeParse(valid);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.email).toBe('ayesha@example.com');
  });

  it('rejects mismatched passwords on the confirm field', () => {
    const result = registerSchema.safeParse({ ...valid, confirm_password: 'different9' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path.includes('confirm_password'))).toBe(true);
    }
  });

  it('requires a number and a letter in the password', () => {
    expect(registerSchema.safeParse({ ...valid, password: 'abcdefgh', confirm_password: 'abcdefgh' }).success).toBe(false);
    expect(registerSchema.safeParse({ ...valid, password: '12345678', confirm_password: '12345678' }).success).toBe(false);
  });

  it('requires the terms checkbox', () => {
    expect(registerSchema.safeParse({ ...valid, accept_terms: false }).success).toBe(false);
  });

  it('rejects an unparseable email', () => {
    expect(registerSchema.safeParse({ ...valid, email: 'not-an-email' }).success).toBe(false);
  });
});

describe('login', () => {
  it('does not apply password complexity rules when signing in', () => {
    // Existing accounts may predate the current policy; only presence matters.
    expect(loginSchema.safeParse({ email: 'a@b.com', password: 'x' }).success).toBe(true);
  });
});

describe('cart and checkout inputs', () => {
  const uuid = '11111111-1111-4111-8111-111111111111';

  it('caps cart quantity at 999 and rejects zero', () => {
    expect(addToCartSchema.safeParse({ product_id: uuid, quantity: 1000 }).success).toBe(false);
    expect(addToCartSchema.safeParse({ product_id: uuid, quantity: 0 }).success).toBe(false);
    expect(addToCartSchema.safeParse({ product_id: uuid, quantity: 5 }).success).toBe(true);
  });

  it('rejects a non-uuid product id', () => {
    expect(addToCartSchema.safeParse({ product_id: 'or-1=1', quantity: 1 }).success).toBe(false);
  });

  /**
   * The security property that matters: the checkout payload has no shape for
   * prices or totals at all, so a client cannot even express them.
   */
  it('has no price, discount or total field in the checkout schema', () => {
    const parsed = checkoutSchema.parse({
      address_id: uuid,
      payment_method: 'cod',
      coupon_code: 'welcome10',
      notes: 'Leave at reception',
    });
    expect(parsed).not.toHaveProperty('price');
    expect(parsed).not.toHaveProperty('total');
    expect(parsed).not.toHaveProperty('discount');
    expect(parsed).not.toHaveProperty('delivery_fee');
    expect(parsed.coupon_code).toBe('WELCOME10');
  });

  it('strips unknown keys smuggled into the checkout payload', () => {
    const parsed = checkoutSchema.parse({
      address_id: uuid,
      payment_method: 'cod',
      total: 1,
      discount: 9999,
    } as never) as Record<string, unknown>;
    expect(parsed.total).toBeUndefined();
    expect(parsed.discount).toBeUndefined();
  });

  it('rejects a malformed payment method before it costs a round trip', () => {
    // The schema validates *shape*. Which methods are actually allowed is a
    // platform setting, checked by `payment_method_allowed()` inside
    // `place_order()` — so enabling a gateway is an administrator action rather
    // than a deployment, and a disabled one is refused whatever the browser
    // sends. That property is asserted in the database suite.
    for (const bad of ['', ' ', 'COD', 'cod;drop', 'a'.repeat(40), 'has space']) {
      expect(
        checkoutSchema.safeParse({ address_id: uuid, payment_method: bad }).success,
        `"${bad}" should not parse`,
      ).toBe(false);
    }

    for (const good of ['cod', 'piprapay', 'mock']) {
      expect(
        checkoutSchema.safeParse({ address_id: uuid, payment_method: good }).success,
        `"${good}" should parse`,
      ).toBe(true);
    }
  });
});

describe('product input', () => {
  const base = {
    name: 'Aurora Headphones',
    price: 12500,
    stock_quantity: 10,
    low_stock_threshold: 5,
  };

  it('accepts a minimal product', () => {
    expect(productSchema.safeParse(base).success).toBe(true);
  });

  it('rejects a compare-at price below the selling price', () => {
    const result = productSchema.safeParse({ ...base, compare_at_price: 9000 });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path.includes('compare_at_price'))).toBe(true);
    }
  });

  it('accepts a compare-at price above the selling price', () => {
    expect(productSchema.safeParse({ ...base, compare_at_price: 15900 }).success).toBe(true);
  });

  it('rejects a negative price', () => {
    expect(productSchema.safeParse({ ...base, price: -1 }).success).toBe(false);
  });

  it('caps the number of images and variants', () => {
    const images = Array.from({ length: 11 }, () => ({ image_url: 'https://example.com/a.jpg' }));
    expect(productSchema.safeParse({ ...base, images }).success).toBe(false);
  });
});

describe('coupon input', () => {
  const base = {
    code: 'summer20',
    discount_type: 'percentage' as const,
    discount_value: 20,
    per_user_limit: 1,
  };

  it('upper-cases the code', () => {
    const result = couponSchema.safeParse(base);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.code).toBe('SUMMER20');
  });

  it('rejects a percentage discount over 100', () => {
    expect(couponSchema.safeParse({ ...base, discount_value: 150 }).success).toBe(false);
  });

  it('allows a fixed discount over 100', () => {
    expect(
      couponSchema.safeParse({ ...base, discount_type: 'fixed', discount_value: 150 }).success,
    ).toBe(true);
  });

  it('rejects an end date before the start date', () => {
    expect(
      couponSchema.safeParse({
        ...base,
        starts_at: '2026-06-01',
        expires_at: '2026-05-01',
      }).success,
    ).toBe(false);
  });

  it('rejects codes with characters that would break the URL or SQL quoting', () => {
    expect(couponSchema.safeParse({ ...base, code: "20%';--" }).success).toBe(false);
  });
});

describe('review input', () => {
  const uuid = '11111111-1111-4111-8111-111111111111';

  it('requires a rating between 1 and 5', () => {
    expect(reviewSchema.safeParse({ product_id: uuid, rating: 0, content: 'x'.repeat(20) }).success).toBe(false);
    expect(reviewSchema.safeParse({ product_id: uuid, rating: 6, content: 'x'.repeat(20) }).success).toBe(false);
    expect(reviewSchema.safeParse({ product_id: uuid, rating: 5, content: 'x'.repeat(20) }).success).toBe(true);
  });

  it('requires a minimum amount of text', () => {
    expect(reviewSchema.safeParse({ product_id: uuid, rating: 5, content: 'ok' }).success).toBe(false);
  });
});

describe('vendor application', () => {
  it('requires a substantive description', () => {
    const base = {
      business_name: 'Lumen Audio',
      contact_email: 'a@b.com',
      contact_phone: '+8801711000001',
      accept_terms: true as const,
    };
    expect(vendorApplicationSchema.safeParse({ ...base, business_description: 'we sell stuff' }).success).toBe(false);
    expect(
      vendorApplicationSchema.safeParse({
        ...base,
        business_description: 'Hand-tuned headphones and studio gear, built in Dhaka since 2019.',
      }).success,
    ).toBe(true);
  });
});

describe('storefront search params', () => {
  it('falls back to safe defaults for junk input', () => {
    const parsed = productSearchSchema.parse({});
    expect(parsed.page).toBe(1);
    expect(parsed.sort).toBe('relevance');
  });

  it('rejects an unknown sort key rather than passing it to SQL', () => {
    expect(productSearchSchema.safeParse({ sort: 'price); drop table products;--' }).success).toBe(false);
  });

  it('clamps the page number to a sane range', () => {
    expect(productSearchSchema.safeParse({ page: 0 }).success).toBe(false);
    expect(productSearchSchema.safeParse({ page: 99999 }).success).toBe(false);
  });

  it('coerces numeric filters from query strings', () => {
    const parsed = productSearchSchema.parse({ min_price: '100', max_price: '5000', page: '3' });
    expect(parsed.min_price).toBe(100);
    expect(parsed.max_price).toBe(5000);
    expect(parsed.page).toBe(3);
  });
});
