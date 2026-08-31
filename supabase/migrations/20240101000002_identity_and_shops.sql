-- ============================================================================
-- Bazario — 0002 · Identity, admin permissions, vendor onboarding, shops
-- ============================================================================

-- ---------------------------------------------------------------------------
-- profiles — 1:1 with auth.users. Created automatically by a trigger (0006).
-- `role` and `status` are privileged columns: a trigger (0006) blocks any
-- self-service change, so a customer can never promote themselves.
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  email        text,
  full_name    text,
  avatar_url   text,
  phone        text,
  role         public.app_role      not null default 'customer',
  status       public.account_status not null default 'active',
  suspended_reason text,
  last_seen_at timestamptz,
  metadata     jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint profiles_full_name_len check (full_name is null or char_length(full_name) between 1 and 120),
  constraint profiles_phone_len     check (phone is null or char_length(phone) between 5 and 32)
);

comment on table  public.profiles is 'Public user profile mirrored from auth.users.';
comment on column public.profiles.role is 'Privileged. Only super admins (or the DB) may change this.';

-- ---------------------------------------------------------------------------
-- admin_permissions — granular capability grants for the ADMIN role.
-- SUPER_ADMIN bypasses this table entirely (has_permission() returns true).
-- ---------------------------------------------------------------------------
create table if not exists public.admin_permissions (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  permission  public.admin_permission not null,
  granted_by  uuid references public.profiles (id) on delete set null,
  granted_at  timestamptz not null default now(),
  primary key (user_id, permission)
);

-- ---------------------------------------------------------------------------
-- shopkeeper_applications — the vendor onboarding funnel.
-- Approval is performed exclusively by a SECURITY DEFINER function (0006) so
-- that the role promotion + shop creation happen atomically and auditably.
-- ---------------------------------------------------------------------------
create table if not exists public.shopkeeper_applications (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references public.profiles (id) on delete cascade,
  business_name        text not null,
  business_description text,
  contact_email        text not null,
  contact_phone        text not null,
  business_address     text,
  business_registration_no text,
  website              text,
  application_data     jsonb not null default '{}'::jsonb,
  status               public.application_status not null default 'pending',
  reviewed_by          uuid references public.profiles (id) on delete set null,
  reviewed_at          timestamptz,
  rejection_reason     text,
  admin_notes          text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint applications_business_name_len check (char_length(business_name) between 2 and 120)
);

-- At most one open application per user.
create unique index if not exists shopkeeper_applications_one_open
  on public.shopkeeper_applications (user_id)
  where status in ('pending', 'more_info_requested');

-- ---------------------------------------------------------------------------
-- shops — a vendor storefront. Only `active` shops are publicly visible and
-- only their products are purchasable (enforced in RLS + the checkout RPC).
-- ---------------------------------------------------------------------------
create table if not exists public.shops (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null references public.profiles (id) on delete cascade,
  application_id uuid references public.shopkeeper_applications (id) on delete set null,
  name          text not null,
  slug          text not null unique,
  description   text,
  logo_url      text,
  logo_path     text,
  banner_url    text,
  banner_path   text,
  phone         text,
  email         text,
  address       text,
  city          text,
  country       text default 'Bangladesh',
  status        public.shop_status not null default 'pending',
  suspended_reason text,
  rating_average numeric(3,2) not null default 0 check (rating_average between 0 and 5),
  rating_count   integer not null default 0 check (rating_count >= 0),
  product_count  integer not null default 0 check (product_count >= 0),
  total_sales    numeric(14,2) not null default 0 check (total_sales >= 0),
  commission_rate numeric(5,2) not null default 0 check (commission_rate between 0 and 100),
  social_links  jsonb not null default '{}'::jsonb,
  policies      jsonb not null default '{}'::jsonb,
  approved_at   timestamptz,
  approved_by   uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint shops_name_len check (char_length(name) between 2 and 120),
  constraint shops_slug_fmt check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$')
);

-- One shop per owner in this release; drop this index to allow multi-shop vendors.
create unique index if not exists shops_owner_unique on public.shops (owner_id);

comment on column public.shops.status is 'Only ''active'' shops are publicly listed and purchasable.';
