/**
 * Shared PostgREST column lists.
 *
 * `products.cost_price` and `product_variants.cost_price` are revoked from the
 * `anon` and `authenticated` roles (migration 0011), so a `select('*')` on
 * either table fails with "permission denied for column". Every query lists
 * columns explicitly, and these constants are the single source for them.
 *
 * Vendors and admins read margin data through the `vendor_products` /
 * `vendor_product_variants` views instead, which carry an ownership predicate.
 */

export const PRODUCT_CARD_COLUMNS =
  'id, name, slug, price, compare_at_price, currency, stock_quantity, track_inventory, ' +
  'status, featured, rating_average, rating_count, sold_count, shop_id, category_id, created_at';

export const PRODUCT_DETAIL_COLUMNS =
  'id, shop_id, category_id, name, slug, short_description, description, sku, barcode, ' +
  'price, compare_at_price, currency, stock_quantity, low_stock_threshold, track_inventory, ' +
  'allow_backorder, weight_grams, status, featured, has_variants, tags, attributes, ' +
  'meta_title, meta_description, rating_average, rating_count, sold_count, view_count, ' +
  'published_at, created_at, updated_at';

export const PRODUCT_ADMIN_COLUMNS =
  PRODUCT_DETAIL_COLUMNS + ', rejection_reason';

export const VARIANT_COLUMNS =
  'id, product_id, name, sku, price, compare_at_price, stock_quantity, attributes, ' +
  'image_url, storage_path, sort_order, is_active, created_at, updated_at';

export const IMAGE_COLUMNS =
  'id, product_id, image_url, storage_path, alt_text, sort_order, is_primary, created_at';

export const SHOP_CARD_COLUMNS =
  'id, name, slug, description, logo_url, banner_url, city, country, status, ' +
  'rating_average, rating_count, product_count, created_at';

export const SHOP_DETAIL_COLUMNS =
  SHOP_CARD_COLUMNS + ', email, phone, address, social_links, policies, approved_at';

export const ORDER_LIST_COLUMNS =
  'id, order_number, total, subtotal, discount, delivery_fee, tax, currency, ' +
  'payment_method, payment_status, order_status, created_at, delivered_at, cancelled_at';

export const ORDER_DETAIL_COLUMNS =
  ORDER_LIST_COLUMNS +
  ', user_id, coupon_code, shipping_address_snapshot, contact_email, contact_phone, notes, cancelled_reason';

export const ORDER_ITEM_COLUMNS =
  'id, order_id, order_shop_id, shop_id, product_id, variant_id, product_name_snapshot, ' +
  'variant_name_snapshot, sku_snapshot, image_url_snapshot, shop_name_snapshot, ' +
  'quantity, unit_price, subtotal';

export const REVIEW_COLUMNS =
  'id, product_id, user_id, shop_id, rating, title, content, images, status, ' +
  'verified_purchase, vendor_reply, vendor_replied_at, created_at';

export const CATEGORY_COLUMNS =
  'id, parent_id, name, slug, description, image_url, icon, path, depth, sort_order, featured, status';
