-- ============================================================================
-- Bazario — 0003 · Catalog: categories, products, images, variants, inventory
-- ============================================================================

-- `array_to_string` is only STABLE (it depends on the element type's output
-- function), so it cannot appear in a generated column. This wrapper is
-- genuinely immutable for text[] and unlocks the stored search_vector below.
create or replace function public.text_array_to_string(p_arr text[])
returns text language sql immutable parallel safe as $$
  select coalesce(array_to_string(p_arr, ' '), '');
$$;

-- ---------------------------------------------------------------------------
-- categories — self-referencing tree. `path` is maintained by a trigger (0006)
-- so descendants can be queried with a single prefix match.
-- ---------------------------------------------------------------------------
create table if not exists public.categories (
  id          uuid primary key default gen_random_uuid(),
  parent_id   uuid references public.categories (id) on delete restrict,
  name        text not null,
  slug        text not null unique,
  description text,
  image_url   text,
  image_path  text,
  icon        text,
  path        text not null default '',
  depth       smallint not null default 0,
  sort_order  integer not null default 0,
  featured    boolean not null default false,
  status      public.content_status not null default 'active',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint categories_name_len check (char_length(name) between 1 and 80),
  constraint categories_slug_fmt check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  constraint categories_not_self_parent check (parent_id is distinct from id)
);

-- ---------------------------------------------------------------------------
-- products
-- `cost_price` is vendor-private: it is never selected by storefront queries
-- and the public read path goes through the `public_products` view (0005).
-- ---------------------------------------------------------------------------
create table if not exists public.products (
  id                   uuid primary key default gen_random_uuid(),
  shop_id              uuid not null references public.shops (id) on delete cascade,
  category_id          uuid references public.categories (id) on delete set null,
  name                 text not null,
  slug                 text not null unique,
  short_description    text,
  description          text,
  sku                  text,
  barcode              text,
  price                numeric(12,2) not null check (price >= 0),
  compare_at_price     numeric(12,2) check (compare_at_price is null or compare_at_price >= 0),
  cost_price           numeric(12,2) check (cost_price is null or cost_price >= 0),
  currency             text not null default 'BDT',
  stock_quantity       integer not null default 0 check (stock_quantity >= 0),
  low_stock_threshold  integer not null default 5 check (low_stock_threshold >= 0),
  track_inventory      boolean not null default true,
  allow_backorder      boolean not null default false,
  weight_grams         integer check (weight_grams is null or weight_grams >= 0),
  status               public.product_status not null default 'draft',
  rejection_reason     text,
  featured             boolean not null default false,
  has_variants         boolean not null default false,
  tags                 text[] not null default '{}',
  attributes           jsonb not null default '{}'::jsonb,
  meta_title           text,
  meta_description     text,
  rating_average       numeric(3,2) not null default 0 check (rating_average between 0 and 5),
  rating_count         integer not null default 0 check (rating_count >= 0),
  sold_count           integer not null default 0 check (sold_count >= 0),
  view_count           integer not null default 0 check (view_count >= 0),
  published_at         timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint products_name_len  check (char_length(name) between 2 and 200),
  constraint products_slug_fmt  check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  constraint products_compare_gt_price check (
    compare_at_price is null or compare_at_price = 0 or compare_at_price > price
  )
);

-- Weighted full-text search vector (name > tags/sku > description).
alter table public.products
  add column if not exists search_vector tsvector
  generated always as (
    setweight(to_tsvector('simple', coalesce(name, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(sku, '')), 'B') ||
    setweight(to_tsvector('simple', public.text_array_to_string(tags)), 'B') ||
    setweight(to_tsvector('simple', coalesce(short_description, '')), 'C') ||
    setweight(to_tsvector('simple', coalesce(description, '')), 'D')
  ) stored;

-- SKU is unique inside a shop, not globally.
create unique index if not exists products_shop_sku_unique
  on public.products (shop_id, sku) where sku is not null;

-- ---------------------------------------------------------------------------
-- product_images
-- ---------------------------------------------------------------------------
create table if not exists public.product_images (
  id           uuid primary key default gen_random_uuid(),
  product_id   uuid not null references public.products (id) on delete cascade,
  image_url    text not null,
  storage_path text,
  alt_text     text,
  sort_order   integer not null default 0,
  is_primary   boolean not null default false,
  created_at   timestamptz not null default now()
);

create unique index if not exists product_images_one_primary
  on public.product_images (product_id) where is_primary;

-- ---------------------------------------------------------------------------
-- product_variants — size / colour / storage / material combinations.
-- `attributes` holds {"Size":"M","Colour":"Black"}.
-- ---------------------------------------------------------------------------
create table if not exists public.product_variants (
  id             uuid primary key default gen_random_uuid(),
  product_id     uuid not null references public.products (id) on delete cascade,
  name           text not null,
  sku            text,
  price          numeric(12,2) not null check (price >= 0),
  compare_at_price numeric(12,2) check (compare_at_price is null or compare_at_price >= 0),
  cost_price     numeric(12,2) check (cost_price is null or cost_price >= 0),
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  attributes     jsonb not null default '{}'::jsonb,
  image_url      text,
  storage_path   text,
  sort_order     integer not null default 0,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint variants_name_len check (char_length(name) between 1 and 120)
);

create unique index if not exists product_variants_sku_unique
  on public.product_variants (product_id, sku) where sku is not null;

-- ---------------------------------------------------------------------------
-- inventory_movements — append-only stock ledger. Written by the checkout and
-- adjustment RPCs only; never updated or deleted.
-- ---------------------------------------------------------------------------
create table if not exists public.inventory_movements (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references public.products (id) on delete cascade,
  variant_id  uuid references public.product_variants (id) on delete cascade,
  shop_id     uuid not null references public.shops (id) on delete cascade,
  change      integer not null,
  stock_after integer not null check (stock_after >= 0),
  reason      public.inventory_reason not null,
  reference_id uuid,
  note        text,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);
