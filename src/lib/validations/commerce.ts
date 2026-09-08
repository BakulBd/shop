import { z } from 'zod';

import { money, optionalText, phone, quantity, slug, stock, uuid } from './common';

/* -------------------------------------------------------------------------- */
/* Addresses                                                                   */
/* -------------------------------------------------------------------------- */
export const addressSchema = z.object({
  label: optionalText(40),
  full_name: z.string().trim().min(2, 'Enter the recipient name.').max(120),
  phone,
  address_line: z.string().trim().min(4, 'Enter the street address.').max(300),
  address_line_2: optionalText(300),
  area: optionalText(80),
  city: z.string().trim().min(2, 'Enter the city.').max(80),
  state: optionalText(80),
  postal_code: optionalText(20),
  country: z.string().trim().min(2).max(80).default('Bangladesh'),
  is_default: z.boolean().default(false),
});
export type AddressInput = z.infer<typeof addressSchema>;

/* -------------------------------------------------------------------------- */
/* Cart & checkout                                                             */
/*                                                                             */
/* Note what is NOT here: no price, no discount, no total. The client may only  */
/* say *what* it wants, never *what it costs*. place_order() computes money.    */
/* -------------------------------------------------------------------------- */
export const addToCartSchema = z.object({
  product_id: uuid,
  variant_id: uuid.nullable().optional(),
  quantity: quantity.default(1),
});
export type AddToCartInput = z.infer<typeof addToCartSchema>;

export const updateCartItemSchema = z.object({
  item_id: uuid,
  quantity: z.coerce.number().int().min(0).max(999),
});

export const checkoutSchema = z.object({
  address_id: uuid,
  /**
   * Which gateway, not whether it is allowed. `place_order()` records the
   * method and `begin_payment()` re-checks the order before any money moves, so
   * the authority is in the database — this only rejects obvious nonsense
   * before a round trip.
   */
  payment_method: z
    .string()
    .trim()
    .min(2, 'Choose a payment method.')
    .max(32)
    .regex(/^[a-z0-9_-]+$/, 'Choose a payment method.'),
  coupon_code: z
    .string()
    .trim()
    .max(32)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v.toUpperCase() : null)),
  notes: optionalText(500),
});
export type CheckoutInput = z.infer<typeof checkoutSchema>;

export const couponCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3, 'Enter a coupon code.')
    .max(32)
    .regex(/^[A-Za-z0-9_-]+$/, 'Coupon codes use letters, numbers, - and _.')
    .transform((v) => v.toUpperCase()),
});

export const cancelOrderSchema = z.object({
  order_id: uuid,
  reason: z.string().trim().min(3, 'Tell us why so the vendor knows.').max(300),
});

/* -------------------------------------------------------------------------- */
/* Products                                                                    */
/* -------------------------------------------------------------------------- */
export const productVariantSchema = z.object({
  id: uuid.optional(),
  name: z.string().trim().min(1, 'Name this option.').max(120),
  sku: optionalText(60),
  price: money,
  stock_quantity: stock,
  attributes: z.record(z.string(), z.string()).default({}),
  image_url: z.string().url().nullable().optional(),
  is_active: z.boolean().default(true),
});
export type ProductVariantInput = z.infer<typeof productVariantSchema>;

export const productSchema = z
  .object({
    name: z.string().trim().min(2, 'Give the product a name.').max(200),
    slug: slug.optional(),
    category_id: uuid.nullable().optional(),
    short_description: optionalText(200),
    description: optionalText(8000),
    sku: optionalText(60),
    barcode: optionalText(60),
    price: money,
    compare_at_price: z.coerce
      .number()
      .min(0)
      .max(99_999_999)
      .nullable()
      .optional()
      .transform((v) => (v ? v : null)),
    cost_price: z.coerce
      .number()
      .min(0)
      .max(99_999_999)
      .nullable()
      .optional()
      .transform((v) => (v ? v : null)),
    stock_quantity: stock.default(0),
    low_stock_threshold: stock.default(5),
    track_inventory: z.boolean().default(true),
    allow_backorder: z.boolean().default(false),
    weight_grams: z.coerce.number().int().min(0).max(1_000_000).nullable().optional(),
    status: z.enum(['draft', 'active', 'archived']).default('draft'),
    featured: z.boolean().default(false),
    tags: z.array(z.string().trim().min(1).max(30)).max(15).default([]),
    attributes: z.record(z.string(), z.string()).default({}),
    meta_title: optionalText(70),
    meta_description: optionalText(180),
    images: z
      .array(
        z.object({
          image_url: z.string().url('Each image needs a valid URL.'),
          storage_path: z.string().nullable().optional(),
          alt_text: optionalText(160),
        }),
      )
      .max(10, 'Up to 10 images per product.')
      .default([]),
    variants: z.array(productVariantSchema).max(50, 'Up to 50 variants.').default([]),
  })
  .refine((d) => !d.compare_at_price || d.compare_at_price > d.price, {
    message: 'The compare-at price must be higher than the selling price.',
    path: ['compare_at_price'],
  });
export type ProductInput = z.infer<typeof productSchema>;

export const inventoryAdjustmentSchema = z.object({
  product_id: uuid,
  variant_id: uuid.nullable().optional(),
  change: z.coerce
    .number({ message: 'Enter a number.' })
    .int('Whole numbers only.')
    .refine((v) => v !== 0, 'Enter a non-zero adjustment.')
    .refine((v) => Math.abs(v) <= 1_000_000, 'That adjustment is too large.'),
  reason: z
    .enum(['manual_adjustment', 'restock', 'damage', 'correction'])
    .default('manual_adjustment'),
  note: optionalText(200),
});
export type InventoryAdjustmentInput = z.infer<typeof inventoryAdjustmentSchema>;

/* -------------------------------------------------------------------------- */
/* Shops & vendor onboarding                                                   */
/* -------------------------------------------------------------------------- */
export const shopProfileSchema = z.object({
  name: z.string().trim().min(2, 'Name your shop.').max(120),
  description: optionalText(2000),
  email: z
    .string()
    .trim()
    .email('Enter a valid email address.')
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : null)),
  phone: z
    .string()
    .trim()
    .max(32)
    .regex(/^[+()\d\s-]*$/, 'Enter a valid phone number.')
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : null)),
  address: optionalText(300),
  city: optionalText(80),
  country: optionalText(80),
  logo_url: z.string().url().nullable().optional(),
  banner_url: z.string().url().nullable().optional(),
  social_links: z.record(z.string(), z.string().url('Enter a full URL.')).default({}),
});
export type ShopProfileInput = z.infer<typeof shopProfileSchema>;

export const vendorApplicationSchema = z.object({
  business_name: z.string().trim().min(2, 'Enter your business name.').max(120),
  business_description: z
    .string()
    .trim()
    .min(30, 'Tell us a little more — at least 30 characters.')
    .max(2000),
  contact_email: z.string().trim().email('Enter a valid email address.'),
  contact_phone: phone,
  business_address: optionalText(300),
  business_registration_no: optionalText(60),
  website: z
    .string()
    .trim()
    .url('Enter a full URL, including https://')
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : null)),
  accept_terms: z.literal(true, { message: 'You must accept the vendor terms.' }),
});
export type VendorApplicationInput = z.infer<typeof vendorApplicationSchema>;

/* -------------------------------------------------------------------------- */
/* Coupons                                                                     */
/* -------------------------------------------------------------------------- */
export const couponSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(3, 'At least 3 characters.')
      .max(32)
      .regex(/^[A-Za-z0-9_-]+$/, 'Letters, numbers, - and _ only.')
      .transform((v) => v.toUpperCase()),
    description: optionalText(200),
    discount_type: z.enum(['percentage', 'fixed']),
    discount_value: z.coerce.number().positive('Must be greater than zero.'),
    minimum_order_amount: money.default(0),
    maximum_discount: z.coerce
      .number()
      .positive()
      .nullable()
      .optional()
      .transform((v) => (v ? v : null)),
    usage_limit: z.coerce
      .number()
      .int()
      .positive()
      .nullable()
      .optional()
      .transform((v) => (v ? v : null)),
    per_user_limit: z.coerce.number().int().min(1).max(100).default(1),
    starts_at: z.string().optional(),
    expires_at: z.string().nullable().optional(),
    status: z.enum(['active', 'inactive']).default('active'),
  })
  .refine((d) => d.discount_type !== 'percentage' || d.discount_value <= 100, {
    message: 'A percentage discount cannot exceed 100%.',
    path: ['discount_value'],
  })
  .refine((d) => !d.expires_at || !d.starts_at || new Date(d.expires_at) > new Date(d.starts_at), {
    message: 'The end date must be after the start date.',
    path: ['expires_at'],
  });
export type CouponInput = z.infer<typeof couponSchema>;

/* -------------------------------------------------------------------------- */
/* Reviews & reports                                                           */
/* -------------------------------------------------------------------------- */
export const reviewSchema = z.object({
  product_id: uuid,
  rating: z.coerce.number().int().min(1, 'Pick a rating.').max(5),
  title: optionalText(120),
  content: z
    .string()
    .trim()
    .min(10, 'Tell other shoppers a little more — at least 10 characters.')
    .max(4000),
});
export type ReviewInput = z.infer<typeof reviewSchema>;

export const vendorReplySchema = z.object({
  review_id: uuid,
  reply: z.string().trim().min(2, 'Write a reply.').max(1000),
});

export const reportSchema = z.object({
  target_type: z.enum(['product', 'shop', 'review', 'user', 'order']),
  target_id: uuid,
  reason: z.enum([
    'counterfeit',
    'prohibited',
    'misleading',
    'offensive',
    'spam',
    'pricing',
    'other',
  ]),
  description: z.string().trim().min(10, 'Add a little detail.').max(2000),
});
export type ReportInput = z.infer<typeof reportSchema>;

/* -------------------------------------------------------------------------- */
/* Admin content                                                               */
/* -------------------------------------------------------------------------- */
export const categorySchema = z.object({
  name: z.string().trim().min(1, 'Name the category.').max(80),
  slug: slug.optional(),
  parent_id: uuid.nullable().optional(),
  description: optionalText(500),
  image_url: z.string().url().nullable().optional(),
  icon: optionalText(40),
  sort_order: z.coerce.number().int().min(0).max(9999).default(0),
  featured: z.boolean().default(false),
  status: z.enum(['active', 'inactive']).default('active'),
});
export type CategoryInput = z.infer<typeof categorySchema>;

export const bannerSchema = z.object({
  title: z.string().trim().min(2, 'Give the banner a title.').max(120),
  subtitle: optionalText(240),
  image_url: z.string().url().nullable().optional(),
  link: optionalText(300),
  cta_label: optionalText(40),
  placement: z.enum(['home_hero', 'home_secondary', 'home_strip']).default('home_hero'),
  sort_order: z.coerce.number().int().min(0).max(999).default(0),
  status: z.enum(['active', 'inactive']).default('active'),
  starts_at: z.string().nullable().optional(),
  expires_at: z.string().nullable().optional(),
});
export type BannerInput = z.infer<typeof bannerSchema>;

export const settingsSchema = z.object({
  site: z.object({
    name: z.string().trim().min(1).max(60),
    tagline: z.string().trim().max(160),
    contact_email: z.string().trim().email(),
    contact_phone: z.string().trim().max(32),
  }),
  currency: z.object({
    code: z.string().trim().length(3).toUpperCase(),
    symbol: z.string().trim().min(1).max(4),
    locale: z.string().trim().min(2).max(12),
    decimals: z.coerce.number().int().min(0).max(4),
  }),
  delivery: z.object({
    flat_fee: money,
    free_over: money,
    per_shop_fee: money,
    estimated_days: z.coerce.number().int().min(0).max(60),
  }),
  tax: z.object({
    enabled: z.boolean(),
    rate: z.coerce.number().min(0).max(100),
    inclusive: z.boolean(),
  }),
  moderation: z.object({
    product_approval_required: z.boolean(),
    review_approval_required: z.boolean(),
    vendor_approval_required: z.boolean(),
  }),
  registration: z.object({
    customer_open: z.boolean(),
    vendor_open: z.boolean(),
    require_email_verification: z.boolean(),
  }),
  features: z.object({
    wishlist: z.boolean(),
    reviews: z.boolean(),
    coupons: z.boolean(),
    vendor_coupons: z.boolean(),
    dark_mode: z.boolean(),
  }),
  maintenance: z.object({ enabled: z.boolean(), message: z.string().trim().max(300) }),
});
export type SettingsInput = z.infer<typeof settingsSchema>;

/* -------------------------------------------------------------------------- */
/* Storefront query params                                                     */
/* -------------------------------------------------------------------------- */
export const productSearchSchema = z.object({
  q: z.string().trim().max(120).optional(),
  category: z.string().trim().max(80).optional(),
  shop: z.string().trim().max(80).optional(),
  min_price: z.coerce.number().min(0).max(99_999_999).optional(),
  max_price: z.coerce.number().min(0).max(99_999_999).optional(),
  rating: z.coerce.number().min(1).max(5).optional(),
  in_stock: z.coerce.boolean().optional(),
  on_sale: z.coerce.boolean().optional(),
  featured: z.coerce.boolean().optional(),
  sort: z
    .enum(['relevance', 'price_asc', 'price_desc', 'newest', 'rating', 'popular', 'discount'])
    .default('relevance'),
  page: z.coerce.number().int().min(1).max(500).default(1),
});
export type ProductSearchParams = z.infer<typeof productSearchSchema>;
