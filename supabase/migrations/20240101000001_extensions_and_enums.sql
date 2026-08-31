-- ============================================================================
-- Bazario — 0001 · Extensions, enums and utility schema
-- ============================================================================
-- Everything downstream depends on this file. Run migrations in filename order.
-- ============================================================================

create extension if not exists "pgcrypto"  with schema extensions;
create extension if not exists "citext"    with schema extensions;
create extension if not exists "pg_trgm"   with schema extensions;
create extension if not exists "unaccent"  with schema extensions;

-- ---------------------------------------------------------------------------
-- Roles & account lifecycle
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.app_role as enum ('customer', 'vendor', 'admin', 'super_admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.account_status as enum ('active', 'suspended', 'banned', 'deactivated');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Shops & vendor onboarding
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.shop_status as enum ('pending', 'active', 'suspended', 'rejected', 'closed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.application_status as enum ('pending', 'approved', 'rejected', 'more_info_requested');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Catalog
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.product_status as enum ('draft', 'pending_review', 'active', 'rejected', 'archived');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.content_status as enum ('active', 'inactive');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Orders & money
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.order_status as enum (
    'pending', 'confirmed', 'processing', 'packed',
    'shipped', 'delivered', 'cancelled', 'returned', 'refunded'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_status as enum (
    'pending', 'paid', 'failed', 'refunded', 'partially_refunded'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.discount_type as enum ('percentage', 'fixed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.inventory_reason as enum (
    'order_placed', 'order_cancelled', 'order_returned',
    'manual_adjustment', 'restock', 'damage', 'correction'
  );
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Community & platform
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.review_status as enum ('pending', 'approved', 'rejected');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.report_status as enum ('open', 'reviewing', 'resolved', 'dismissed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.notification_type as enum (
    'system', 'order', 'payment', 'shop', 'product', 'promotion', 'review', 'account'
  );
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Granular admin permissions. SUPER_ADMIN implicitly holds every value.
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.admin_permission as enum (
    'users.read',      'users.write',
    'shops.read',      'shops.write',      'shops.approve',
    'products.read',   'products.write',   'products.moderate',
    'orders.read',     'orders.write',
    'categories.write',
    'coupons.write',
    'reviews.moderate',
    'reports.read',    'reports.write',
    'banners.write',
    'analytics.read',
    'settings.write',
    'audit_logs.read',
    'admins.manage'
  );
exception when duplicate_object then null; end $$;
