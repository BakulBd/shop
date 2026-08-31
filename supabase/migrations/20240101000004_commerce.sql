-- ============================================================================
-- Bazario — 0004 · Commerce: addresses, cart, wishlist, coupons, orders
-- ============================================================================

-- ---------------------------------------------------------------------------
-- addresses
-- ---------------------------------------------------------------------------
create table if not exists public.addresses (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  label        text,
  full_name    text not null,
  phone        text not null,
  address_line text not null,
  address_line_2 text,
  area         text,
  city         text not null,
  state        text,
  postal_code  text,
  country      text not null default 'Bangladesh',
  is_default   boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint addresses_full_name_len check (char_length(full_name) between 2 and 120),
  constraint addresses_phone_len     check (char_length(phone) between 5 and 32),
  constraint addresses_line_len      check (char_length(address_line) between 3 and 300)
);

create unique index if not exists addresses_one_default
  on public.addresses (user_id) where is_default;

-- ---------------------------------------------------------------------------
-- carts / cart_items
-- price_snapshot is a *display convenience only*. Checkout always re-reads the
-- authoritative price from products/product_variants inside the RPC.
-- ---------------------------------------------------------------------------
create table if not exists public.carts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null unique references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.cart_items (
  id              uuid primary key default gen_random_uuid(),
  cart_id         uuid not null references public.carts (id) on delete cascade,
  product_id      uuid not null references public.products (id) on delete cascade,
  variant_id      uuid references public.product_variants (id) on delete cascade,
  quantity        integer not null check (quantity > 0 and quantity <= 999),
  price_snapshot  numeric(12,2) not null default 0 check (price_snapshot >= 0),
  saved_for_later boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- One row per (cart, product, variant). NULL variant needs its own index.
create unique index if not exists cart_items_unique_variant
  on public.cart_items (cart_id, product_id, variant_id) where variant_id is not null;
create unique index if not exists cart_items_unique_novariant
  on public.cart_items (cart_id, product_id) where variant_id is null;

-- ---------------------------------------------------------------------------
-- wishlists / wishlist_items
-- ---------------------------------------------------------------------------
create table if not exists public.wishlists (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null unique references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.wishlist_items (
  id          uuid primary key default gen_random_uuid(),
  wishlist_id uuid not null references public.wishlists (id) on delete cascade,
  product_id  uuid not null references public.products (id) on delete cascade,
  created_at  timestamptz not null default now(),
  unique (wishlist_id, product_id)
);

-- ---------------------------------------------------------------------------
-- coupons — platform-wide when shop_id is null, otherwise shop-scoped.
-- Always validated server-side (see validate_coupon() / place_order()).
-- ---------------------------------------------------------------------------
create table if not exists public.coupons (
  id                   uuid primary key default gen_random_uuid(),
  shop_id              uuid references public.shops (id) on delete cascade,
  code                 text not null,
  description          text,
  discount_type        public.discount_type not null,
  discount_value       numeric(12,2) not null check (discount_value > 0),
  minimum_order_amount numeric(12,2) not null default 0 check (minimum_order_amount >= 0),
  maximum_discount     numeric(12,2) check (maximum_discount is null or maximum_discount > 0),
  usage_limit          integer check (usage_limit is null or usage_limit > 0),
  per_user_limit       integer not null default 1 check (per_user_limit > 0),
  used_count           integer not null default 0 check (used_count >= 0),
  starts_at            timestamptz not null default now(),
  expires_at           timestamptz,
  status               public.content_status not null default 'active',
  created_by           uuid references public.profiles (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint coupons_code_fmt check (code ~ '^[A-Z0-9_-]{3,32}$'),
  constraint coupons_percentage_range check (
    discount_type <> 'percentage' or discount_value <= 100
  ),
  constraint coupons_valid_window check (expires_at is null or expires_at > starts_at)
);

create unique index if not exists coupons_code_unique on public.coupons (upper(code));

create table if not exists public.coupon_redemptions (
  id         uuid primary key default gen_random_uuid(),
  coupon_id  uuid not null references public.coupons (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  order_id   uuid,
  amount     numeric(12,2) not null check (amount >= 0),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- orders — one row per customer checkout.
-- Every monetary column is written exclusively by place_order(); RLS forbids
-- customers from ever writing to this table directly.
-- ---------------------------------------------------------------------------
create table if not exists public.orders (
  id                        uuid primary key default gen_random_uuid(),
  user_id                   uuid not null references public.profiles (id) on delete restrict,
  order_number              text not null unique,
  subtotal                  numeric(12,2) not null check (subtotal >= 0),
  discount                  numeric(12,2) not null default 0 check (discount >= 0),
  delivery_fee              numeric(12,2) not null default 0 check (delivery_fee >= 0),
  tax                       numeric(12,2) not null default 0 check (tax >= 0),
  total                     numeric(12,2) not null check (total >= 0),
  currency                  text not null default 'BDT',
  coupon_id                 uuid references public.coupons (id) on delete set null,
  coupon_code               text,
  payment_method            text not null default 'cod',
  payment_status            public.payment_status not null default 'pending',
  order_status              public.order_status not null default 'pending',
  shipping_address_snapshot jsonb not null,
  contact_email             text,
  contact_phone             text,
  notes                     text,
  cancelled_reason          text,
  cancelled_at              timestamptz,
  delivered_at              timestamptz,
  placed_ip                 inet,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- order_shops — the multi-vendor split. One sub-order per shop in an order, so
-- each vendor fulfils independently while the customer sees one order.
-- ---------------------------------------------------------------------------
create table if not exists public.order_shops (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references public.orders (id) on delete cascade,
  shop_id      uuid not null references public.shops (id) on delete restrict,
  subtotal     numeric(12,2) not null check (subtotal >= 0),
  discount     numeric(12,2) not null default 0 check (discount >= 0),
  delivery_fee numeric(12,2) not null default 0 check (delivery_fee >= 0),
  total        numeric(12,2) not null check (total >= 0),
  status       public.order_status not null default 'pending',
  tracking_number text,
  courier      text,
  vendor_note  text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (order_id, shop_id)
);

-- ---------------------------------------------------------------------------
-- order_items — immutable snapshots so history never changes when a vendor
-- edits or deletes a product.
-- ---------------------------------------------------------------------------
create table if not exists public.order_items (
  id                     uuid primary key default gen_random_uuid(),
  order_id               uuid not null references public.orders (id) on delete cascade,
  order_shop_id          uuid not null references public.order_shops (id) on delete cascade,
  shop_id                uuid not null references public.shops (id) on delete restrict,
  product_id             uuid references public.products (id) on delete set null,
  variant_id             uuid references public.product_variants (id) on delete set null,
  product_name_snapshot  text not null,
  variant_name_snapshot  text,
  sku_snapshot           text,
  image_url_snapshot     text,
  shop_name_snapshot     text not null,
  quantity               integer not null check (quantity > 0),
  unit_price             numeric(12,2) not null check (unit_price >= 0),
  subtotal               numeric(12,2) not null check (subtotal >= 0),
  created_at             timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- order_events — customer-visible fulfilment timeline.
-- ---------------------------------------------------------------------------
create table if not exists public.order_events (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references public.orders (id) on delete cascade,
  order_shop_id uuid references public.order_shops (id) on delete cascade,
  status        public.order_status not null,
  message       text,
  actor_id      uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- payments — provider-agnostic. Raw card data is never stored.
-- ---------------------------------------------------------------------------
create table if not exists public.payments (
  id             uuid primary key default gen_random_uuid(),
  order_id       uuid not null references public.orders (id) on delete cascade,
  provider       text not null default 'cod',
  transaction_id text,
  amount         numeric(12,2) not null check (amount >= 0),
  currency       text not null default 'BDT',
  status         public.payment_status not null default 'pending',
  failure_reason text,
  metadata       jsonb not null default '{}'::jsonb,
  paid_at        timestamptz,
  refunded_at    timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create unique index if not exists payments_provider_txn_unique
  on public.payments (provider, transaction_id) where transaction_id is not null;

alter table public.coupon_redemptions
  drop constraint if exists coupon_redemptions_order_id_fkey;
alter table public.coupon_redemptions
  add constraint coupon_redemptions_order_id_fkey
  foreign key (order_id) references public.orders (id) on delete cascade;
