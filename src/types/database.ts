/**
 * Database types.
 *
 * Hand-maintained to match `supabase/migrations`. Regenerate against a live
 * project at any time with:
 *
 *   npm run db:types      # supabase gen types typescript --linked
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type AppRole = 'customer' | 'vendor' | 'admin' | 'super_admin';
export type AccountStatus = 'active' | 'suspended' | 'banned' | 'deactivated';
export type ShopStatus = 'pending' | 'active' | 'suspended' | 'rejected' | 'closed';
export type ApplicationStatus = 'pending' | 'approved' | 'rejected' | 'more_info_requested';
export type ProductStatus = 'draft' | 'pending_review' | 'active' | 'rejected' | 'archived';
export type ContentStatus = 'active' | 'inactive';
export type OrderStatus =
  | 'pending' | 'confirmed' | 'processing' | 'packed'
  | 'shipped' | 'delivered' | 'cancelled' | 'returned' | 'refunded';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded' | 'partially_refunded';
export type DiscountType = 'percentage' | 'fixed';
export type InventoryReason =
  | 'order_placed' | 'order_cancelled' | 'order_returned'
  | 'manual_adjustment' | 'restock' | 'damage' | 'correction';
export type ReviewStatus = 'pending' | 'approved' | 'rejected';
export type ReportStatus = 'open' | 'reviewing' | 'resolved' | 'dismissed';
export type NotificationType =
  | 'system' | 'order' | 'payment' | 'shop' | 'product' | 'promotion' | 'review' | 'account';

export type AdminPermission =
  | 'users.read' | 'users.write'
  | 'shops.read' | 'shops.write' | 'shops.approve'
  | 'products.read' | 'products.write' | 'products.moderate'
  | 'orders.read' | 'orders.write'
  | 'categories.write'
  | 'coupons.write'
  | 'reviews.moderate'
  | 'reports.read' | 'reports.write'
  | 'banners.write'
  | 'analytics.read'
  | 'settings.write'
  | 'audit_logs.read'
  | 'payouts.read'
  | 'payouts.write'
  | 'admins.manage';

export interface Profile {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  phone: string | null;
  role: AppRole;
  status: AccountStatus;
  suspended_reason: string | null;
  last_seen_at: string | null;
  metadata: Json;
  created_at: string;
  updated_at: string;
}

export interface Shop {
  id: string;
  owner_id: string;
  application_id: string | null;
  name: string;
  slug: string;
  description: string | null;
  logo_url: string | null;
  logo_path: string | null;
  banner_url: string | null;
  banner_path: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  country: string | null;
  status: ShopStatus;
  suspended_reason: string | null;
  rating_average: number;
  rating_count: number;
  product_count: number;
  total_sales: number;
  commission_rate: number;
  social_links: Json;
  policies: Json;
  approved_at: string | null;
  approved_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ShopkeeperApplication {
  id: string;
  user_id: string;
  business_name: string;
  business_description: string | null;
  contact_email: string;
  contact_phone: string;
  business_address: string | null;
  business_registration_no: string | null;
  website: string | null;
  application_data: Json;
  status: ApplicationStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
  admin_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  parent_id: string | null;
  name: string;
  slug: string;
  description: string | null;
  image_url: string | null;
  image_path: string | null;
  icon: string | null;
  path: string;
  depth: number;
  sort_order: number;
  featured: boolean;
  status: ContentStatus;
  created_at: string;
  updated_at: string;
}

export interface Product {
  id: string;
  shop_id: string;
  category_id: string | null;
  name: string;
  slug: string;
  short_description: string | null;
  description: string | null;
  sku: string | null;
  barcode: string | null;
  price: number;
  compare_at_price: number | null;
  /** Vendor-private. Only present on rows read through `vendor_products`. */
  cost_price?: number | null;
  currency: string;
  stock_quantity: number;
  low_stock_threshold: number;
  track_inventory: boolean;
  allow_backorder: boolean;
  weight_grams: number | null;
  status: ProductStatus;
  rejection_reason: string | null;
  featured: boolean;
  has_variants: boolean;
  tags: string[];
  attributes: Record<string, string>;
  meta_title: string | null;
  meta_description: string | null;
  rating_average: number;
  rating_count: number;
  sold_count: number;
  view_count: number;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductImage {
  id: string;
  product_id: string;
  image_url: string;
  storage_path: string | null;
  alt_text: string | null;
  sort_order: number;
  is_primary: boolean;
  created_at: string;
}

export interface ProductVariant {
  id: string;
  product_id: string;
  name: string;
  sku: string | null;
  price: number;
  compare_at_price: number | null;
  cost_price?: number | null;
  stock_quantity: number;
  attributes: Record<string, string>;
  image_url: string | null;
  storage_path: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface InventoryMovement {
  id: string;
  product_id: string;
  variant_id: string | null;
  shop_id: string;
  change: number;
  stock_after: number;
  reason: InventoryReason;
  reference_id: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
}

export interface Address {
  id: string;
  user_id: string;
  label: string | null;
  full_name: string;
  phone: string;
  address_line: string;
  address_line_2: string | null;
  area: string | null;
  city: string;
  state: string | null;
  postal_code: string | null;
  country: string;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export interface CartItem {
  id: string;
  cart_id: string;
  product_id: string;
  variant_id: string | null;
  quantity: number;
  price_snapshot: number;
  saved_for_later: boolean;
  created_at: string;
  updated_at: string;
}

export interface Coupon {
  id: string;
  shop_id: string | null;
  code: string;
  description: string | null;
  discount_type: DiscountType;
  discount_value: number;
  minimum_order_amount: number;
  maximum_discount: number | null;
  usage_limit: number | null;
  per_user_limit: number;
  used_count: number;
  starts_at: string;
  expires_at: string | null;
  status: ContentStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ShippingAddressSnapshot {
  full_name: string;
  phone: string;
  address_line: string;
  address_line_2: string | null;
  area: string | null;
  city: string;
  state: string | null;
  postal_code: string | null;
  country: string;
  label: string | null;
}

export interface Order {
  id: string;
  user_id: string;
  order_number: string;
  subtotal: number;
  discount: number;
  delivery_fee: number;
  tax: number;
  total: number;
  currency: string;
  coupon_id: string | null;
  coupon_code: string | null;
  payment_method: string;
  payment_status: PaymentStatus;
  order_status: OrderStatus;
  shipping_address_snapshot: ShippingAddressSnapshot;
  contact_email: string | null;
  contact_phone: string | null;
  notes: string | null;
  cancelled_reason: string | null;
  cancelled_at: string | null;
  delivered_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderShop {
  id: string;
  order_id: string;
  shop_id: string;
  subtotal: number;
  discount: number;
  delivery_fee: number;
  total: number;
  status: OrderStatus;
  tracking_number: string | null;
  courier: string | null;
  vendor_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: string;
  order_id: string;
  order_shop_id: string;
  shop_id: string;
  product_id: string | null;
  variant_id: string | null;
  product_name_snapshot: string;
  variant_name_snapshot: string | null;
  sku_snapshot: string | null;
  image_url_snapshot: string | null;
  shop_name_snapshot: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
  created_at: string;
}

export interface OrderEvent {
  id: string;
  order_id: string;
  order_shop_id: string | null;
  status: OrderStatus;
  message: string | null;
  actor_id: string | null;
  created_at: string;
}

export interface Payment {
  id: string;
  order_id: string;
  provider: string;
  transaction_id: string | null;
  amount: number;
  currency: string;
  status: PaymentStatus;
  failure_reason: string | null;
  metadata: Json;
  paid_at: string | null;
  refunded_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Review {
  id: string;
  product_id: string;
  user_id: string;
  order_item_id: string | null;
  shop_id: string;
  rating: number;
  title: string | null;
  content: string | null;
  images: string[];
  status: ReviewStatus;
  verified_purchase: boolean;
  vendor_reply: string | null;
  vendor_replied_at: string | null;
  moderated_by: string | null;
  moderation_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface Notification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: NotificationType;
  link: string | null;
  read: boolean;
  read_at: string | null;
  data: Json;
  created_at: string;
}

export interface Banner {
  id: string;
  title: string;
  subtitle: string | null;
  image_url: string | null;
  image_path: string | null;
  link: string | null;
  cta_label: string | null;
  placement: string;
  sort_order: number;
  status: ContentStatus;
  starts_at: string | null;
  expires_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Report {
  id: string;
  reporter_id: string | null;
  target_type: 'product' | 'shop' | 'review' | 'user' | 'order';
  target_id: string;
  reason: string;
  description: string | null;
  status: ReportStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  resolution_note: string | null;
  created_at: string;
}

export interface AuditLog {
  id: number;
  actor_id: string | null;
  actor_email: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  old_data: Json | null;
  new_data: Json | null;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}

export interface SettingRow {
  key: string;
  value: Json;
  description: string | null;
  is_public: boolean;
  updated_by: string | null;
  updated_at: string;
}

/* -------------------------------------------------------------------------- */
/* RPC shapes                                                                  */
/* -------------------------------------------------------------------------- */

export interface SearchProductRow {
  id: string;
  name: string;
  slug: string;
  price: number;
  compare_at_price: number | null;
  rating_average: number;
  rating_count: number;
  sold_count: number;
  stock_quantity: number;
  featured: boolean;
  created_at: string;
  shop_id: string;
  shop_name: string;
  shop_slug: string;
  category_id: string | null;
  category_name: string | null;
  category_slug: string | null;
  image_url: string | null;
  total_count: number;
}

export interface SearchSuggestion {
  kind: 'product' | 'category' | 'shop';
  label: string;
  slug: string;
  image_url: string | null;
}

export interface PlaceOrderResult {
  order_id: string;
  order_number: string;
  subtotal: number;
  discount: number;
  delivery_fee: number;
  tax: number;
  total: number;
}

export type CouponValidation =
  | { valid: false; reason: string }
  | {
      valid: true;
      coupon_id: string;
      code: string;
      discount: number;
      discount_type: DiscountType;
      discount_value: number;
      shop_id: string | null;
      description: string | null;
    };

export interface VendorOrderDetail {
  order_shop_id: string;
  order_id: string;
  order_number: string;
  placed_at: string;
  status: OrderStatus;
  tracking_number: string | null;
  courier: string | null;
  vendor_note: string | null;
  subtotal: number;
  discount: number;
  total: number;
  payment_method: string;
  payment_status: PaymentStatus;
  customer_name: string | null;
  customer_phone: string | null;
  shipping_address: ShippingAddressSnapshot;
  notes: string | null;
  items: Array<{
    id: string;
    product_id: string | null;
    name: string;
    variant: string | null;
    sku: string | null;
    image_url: string | null;
    quantity: number;
    unit_price: number;
    subtotal: number;
  }>;
}

export interface AdminStats {
  revenue: number;
  orders: number;
  average_order_value: number;
  pending_orders: number;
  total_users: number;
  new_users: number;
  active_users: number;
  total_shops: number;
  active_shops: number;
  pending_applications: number;
  total_products: number;
  active_products: number;
  pending_products: number;
  low_stock_products: number;
  pending_reviews: number;
  open_reports: number;
}

export interface VendorStats {
  shop_id: string;
  revenue: number;
  lifetime_revenue: number;
  orders: number;
  units_sold: number;
  average_order_value: number;
  pending_orders: number;
  total_products: number;
  active_products: number;
  draft_products: number;
  low_stock: number;
  out_of_stock: number;
  rating: number;
  rating_count: number;
  customers: number;
}

export interface SalesSeriesPoint {
  bucket: string;
  revenue: number;
  orders: number;
}
