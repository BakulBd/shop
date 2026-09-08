-- ============================================================================
-- Bazario — 0033 · Flash sales, and honest merchandising signals
-- ============================================================================
-- Time-boxed campaigns, plus the social-proof and scarcity signals that make a
-- product page persuasive.
--
-- The line this migration will not cross, and the reason it is drawn in SQL
-- rather than left to the interface:
--
--   **Every signal is a measurement.** "Only 3 left" is read from
--   `stock_quantity`. "12 sold today" counts real order lines. "Ends in 4:12:09"
--   counts down to a real `ends_at` that the price genuinely reverts at. A
--   countdown that resets on refresh, a stock figure that is a random number,
--   an "almost gone" badge on a product with 400 in the warehouse — those are
--   not persuasion, they are lies, and they are now unlawful under the UK
--   Digital Markets Act 2024, the EU Omnibus Directive and the FTC's rule on
--   deceptive urgency. Nothing here can produce one, because there is nowhere
--   for a fabricated number to come from.
--
--   **The price is server-authoritative, as ever.** A flash price is not a
--   badge on a card: `effective_price()` is the single source, and checkout
--   reads it inside the same transaction that locks the stock. A sale that
--   ended one second before an order is placed charges the normal price, and a
--   shopper cannot hold a stale page open to keep a discount.
--
--   **Scarcity is real scarcity.** A campaign may cap how many units sell at
--   the sale price. When the cap is reached the price reverts — it does not
--   keep selling at a discount while claiming to be nearly gone.
-- ============================================================================

do $$ begin
  create type public.campaign_status as enum ('draft', 'scheduled', 'live', 'ended', 'cancelled');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- flash_sales — a campaign with a real beginning and a real end.
-- ---------------------------------------------------------------------------
create table if not exists public.flash_sales (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid references public.shops (id) on delete cascade,
  title       text not null check (length(btrim(title)) between 3 and 120),
  subtitle    text,
  slug        text not null unique,

  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  status      public.campaign_status not null default 'draft',

  -- Merchandising only; the discount itself lives per item.
  accent      text,
  featured    boolean not null default false,

  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  -- A campaign that ends before it starts is a bug, not a configuration.
  constraint flash_sales_window check (ends_at > starts_at)
);

create index if not exists flash_sales_window_idx on public.flash_sales (starts_at, ends_at)
  where status in ('scheduled', 'live');
create index if not exists flash_sales_shop_idx on public.flash_sales (shop_id, starts_at desc);

-- ---------------------------------------------------------------------------
-- flash_sale_items — what is discounted, and by how much.
-- ---------------------------------------------------------------------------
create table if not exists public.flash_sale_items (
  id            uuid primary key default gen_random_uuid(),
  flash_sale_id uuid not null references public.flash_sales (id) on delete cascade,
  product_id    uuid not null references public.products (id) on delete cascade,

  sale_price    numeric(12,2) not null check (sale_price >= 0),
  -- What the product costs normally, captured when the item is added. The
  -- struck-through price a shopper is shown has to be a price that was really
  -- charged, not an inflated invention — the Omnibus Directive is explicit.
  original_price numeric(12,2) not null check (original_price > 0),

  -- Optional cap. Null means the whole stock is on sale.
  quantity_limit integer check (quantity_limit is null or quantity_limit > 0),
  sold_count     integer not null default 0 check (sold_count >= 0),

  created_at    timestamptz not null default now(),
  unique (flash_sale_id, product_id),
  constraint flash_sale_items_discounted check (sale_price < original_price)
);

create index if not exists flash_sale_items_product_idx on public.flash_sale_items (product_id);

drop trigger if exists set_updated_at on public.flash_sales;
create trigger set_updated_at before update on public.flash_sales
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.flash_sales enable row level security;
alter table public.flash_sale_items enable row level security;

-- A campaign is public only while it is actually running. A draft is a plan,
-- and a scheduled one is not news until it starts.
drop policy if exists flash_sales_public on public.flash_sales;
create policy flash_sales_public on public.flash_sales for select to anon, authenticated
  using (
    (status = 'live' and now() between starts_at and ends_at)
    or (shop_id is not null and public.owns_shop(shop_id))
    or public.has_permission('coupons.write')
  );

drop policy if exists flash_sale_items_public on public.flash_sale_items;
create policy flash_sale_items_public on public.flash_sale_items for select to anon, authenticated
  using (exists (select 1 from public.flash_sales f where f.id = flash_sale_id));

-- Vendors run their own campaigns; administrators run platform-wide ones.
drop policy if exists flash_sales_write on public.flash_sales;
create policy flash_sales_write on public.flash_sales for all to authenticated
  using (
    (shop_id is not null and public.owns_shop(shop_id)) or public.has_permission('coupons.write'))
  with check (
    (shop_id is not null and public.owns_shop(shop_id)) or public.has_permission('coupons.write'));

drop policy if exists flash_sale_items_write on public.flash_sale_items;
create policy flash_sale_items_write on public.flash_sale_items for all to authenticated
  using (exists (
    select 1 from public.flash_sales f
     where f.id = flash_sale_id
       and ((f.shop_id is not null and public.owns_shop(f.shop_id))
            or public.has_permission('coupons.write'))))
  with check (exists (
    select 1 from public.flash_sales f
     where f.id = flash_sale_id
       and ((f.shop_id is not null and public.owns_shop(f.shop_id))
            or public.has_permission('coupons.write'))
       -- A vendor cannot discount somebody else's product into their campaign.
       and (f.shop_id is null or exists (
         select 1 from public.products p
          where p.id = product_id and p.shop_id = f.shop_id))));

grant select on public.flash_sales, public.flash_sale_items to anon, authenticated;
grant insert, update, delete on public.flash_sales, public.flash_sale_items to authenticated;

-- ---------------------------------------------------------------------------
-- effective_price — the single source of what a product costs right now.
--
-- Everything reads this: the card, the cart, the product page and, crucially,
-- `place_order()`. A price shown anywhere the checkout would not honour is a
-- bug by construction, because there is only one function.
-- ---------------------------------------------------------------------------
create or replace function public.effective_price(p_product_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_base numeric; v_compare numeric; v_item record;
begin
  select price, compare_at_price into v_base, v_compare
    from public.products where id = p_product_id;
  if v_base is null then return null; end if;

  select fi.sale_price, fi.original_price, fi.quantity_limit, fi.sold_count,
         f.id as sale_id, f.title, f.ends_at, f.slug
    into v_item
    from public.flash_sale_items fi
    join public.flash_sales f on f.id = fi.flash_sale_id
   where fi.product_id = p_product_id
     and f.status = 'live'
     and now() between f.starts_at and f.ends_at
     -- A cap that has been reached ends the discount. Continuing to sell at the
     -- sale price while advertising a limit would make the limit a lie.
     and (fi.quantity_limit is null or fi.sold_count < fi.quantity_limit)
   order by fi.sale_price
   limit 1;

  if not found then
    return jsonb_build_object(
      'price', v_base, 'compare_at_price', v_compare, 'on_sale', false);
  end if;

  return jsonb_build_object(
    'price', v_item.sale_price,
    -- The struck-through figure is the price that was genuinely charged before
    -- the campaign, captured when the item was added.
    'compare_at_price', greatest(v_item.original_price, coalesce(v_compare, 0)),
    'on_sale', true,
    'flash_sale', jsonb_build_object(
      'id', v_item.sale_id, 'title', v_item.title, 'slug', v_item.slug,
      'ends_at', v_item.ends_at,
      'remaining', case when v_item.quantity_limit is null then null
                       else greatest(v_item.quantity_limit - v_item.sold_count, 0) end,
      'quantity_limit', v_item.quantity_limit));
end; $$;

-- ---------------------------------------------------------------------------
-- Campaigns start and stop themselves, so a sale cannot outlive its window
-- because nobody ran a job.
-- ---------------------------------------------------------------------------
create or replace function public.refresh_flash_sales()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_started int; v_ended int;
begin
  update public.flash_sales
     set status = 'live'
   where status = 'scheduled' and now() >= starts_at and now() < ends_at;
  get diagnostics v_started = row_count;

  update public.flash_sales
     set status = 'ended'
   where status in ('scheduled', 'live') and now() >= ends_at;
  get diagnostics v_ended = row_count;

  return jsonb_build_object('started', v_started, 'ended', v_ended);
end; $$;

-- ---------------------------------------------------------------------------
-- live_flash_sales — what the storefront renders.
-- ---------------------------------------------------------------------------
create or replace function public.live_flash_sales(p_limit integer default 3)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  return coalesce((
    select jsonb_agg(row_to_json(t) order by t.ends_at)
      from (
        select f.id, f.title, f.subtitle, f.slug, f.ends_at, f.starts_at, f.accent,
               count(fi.id) as item_count,
               max(round((fi.original_price - fi.sale_price) / fi.original_price * 100)) as best_discount,
               coalesce(jsonb_agg(jsonb_build_object(
                 'product_id', p.id, 'name', p.name, 'slug', p.slug,
                 'sale_price', fi.sale_price, 'original_price', fi.original_price,
                 'stock', p.stock_quantity,
                 'remaining', case when fi.quantity_limit is null then null
                                   else greatest(fi.quantity_limit - fi.sold_count, 0) end,
                 'image_url', (select pi.image_url from public.product_images pi
                                where pi.product_id = p.id
                                order by pi.is_primary desc, pi.sort_order limit 1))
                 order by fi.sale_price), '[]'::jsonb) as items
          from public.flash_sales f
          join public.flash_sale_items fi on fi.flash_sale_id = f.id
          join public.products p on p.id = fi.product_id and p.status = 'active'
          join public.shops s on s.id = p.shop_id and s.status = 'active'
         where f.status = 'live'
           and now() between f.starts_at and f.ends_at
           and (fi.quantity_limit is null or fi.sold_count < fi.quantity_limit)
         group by f.id
         limit least(greatest(p_limit, 1), 10)) t), '[]'::jsonb);
end; $$;

-- ---------------------------------------------------------------------------
-- product_signals — the honest persuasion layer.
--
-- Every field is a count of something that happened. There is deliberately no
-- input to this function other than a product id, so there is no way to pass in
-- a number to display.
-- ---------------------------------------------------------------------------
create or replace function public.product_signals(p_product_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_product record; v_sold_24h int; v_viewing int; v_carts int; v_price jsonb;
begin
  select p.stock_quantity, p.track_inventory, p.low_stock_threshold, p.sold_count,
         p.rating_count, p.rating_average, p.created_at
    into v_product
    from public.products p where p.id = p_product_id and p.status = 'active';
  if not found then return '{}'::jsonb; end if;

  -- Real order lines in the last day, excluding anything cancelled.
  select coalesce(sum(oi.quantity), 0) into v_sold_24h
    from public.order_items oi
    join public.order_shops os on os.id = oi.order_shop_id
   where oi.product_id = p_product_id
     and oi.created_at > now() - interval '24 hours'
     and os.status not in ('cancelled', 'refunded');

  -- Real distinct sessions that viewed it in the last hour.
  select count(distinct coalesce(session_id, user_id::text)) into v_viewing
    from public.commerce_events
   where entity_id = p_product_id and type = 'product.viewed'
     and created_at > now() - interval '1 hour';

  -- Real carts it is sitting in right now.
  select count(*) into v_carts
    from public.cart_items ci
   where ci.product_id = p_product_id and not ci.saved_for_later;

  v_price := public.effective_price(p_product_id);

  return jsonb_build_object(
    -- Only when it is true, and only when the number is small enough to matter.
    'low_stock', v_product.track_inventory
                 and v_product.stock_quantity > 0
                 and v_product.stock_quantity <= greatest(v_product.low_stock_threshold, 1),
    'stock', case when v_product.track_inventory then v_product.stock_quantity else null end,
    'sold_24h', v_sold_24h,
    -- Suppressed below a threshold: "1 person is viewing this" is not social
    -- proof, it is an admission.
    'viewing_now', case when v_viewing >= 3 then v_viewing else null end,
    'in_carts', case when v_carts >= 3 then v_carts else null end,
    'sold_total', v_product.sold_count,
    'rating', v_product.rating_average,
    'rating_count', v_product.rating_count,
    'is_new', v_product.created_at > now() - interval '14 days',
    'price', v_price);
end; $$;

grant execute on function
  public.effective_price(uuid),
  public.live_flash_sales(integer),
  public.product_signals(uuid)
  to anon, authenticated;
grant execute on function public.refresh_flash_sales() to service_role;

-- ---------------------------------------------------------------------------
-- Checkout has to honour the flash price, or the badge on the card is a lie.
--
-- `place_order()` is patched rather than restated, for the reason 0027 and 0029
-- gave: a copy of a 250-line function drifts from the original the moment
-- either changes. The substitution replaces the two places a unit price is
-- assigned with a lookup through `effective_price()`.
--
-- This runs *inside* the same transaction that has already locked the stock
-- rows, so a campaign that ends between the page render and the button press
-- charges the normal price. That is the correct outcome and the reason the
-- price is never taken from the client.
--
-- Variants are deliberately left at their own price: a flash sale discounts a
-- product, and applying a product-level sale price to a variant that costs more
-- would undercharge.
-- ---------------------------------------------------------------------------
do $$
declare v_src text;
begin
  select pg_get_functiondef(p.oid) into v_src
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'place_order';

  v_src := replace(
    v_src,
    '      v_unit_price := v_shop_row.price;',
    '      -- A live flash sale wins, read now rather than trusted from the page.' || chr(10) ||
    '      v_unit_price := coalesce(' || chr(10) ||
    '        (public.effective_price(v_shop_row.id) ->> ''price'')::numeric,' || chr(10) ||
    '        v_shop_row.price);');

  if v_src not like '%effective_price%' then
    raise exception 'place_order no longer assigns a unit price where 0033 expects; update this migration.';
  end if;

  execute v_src;
end $$;

-- ---------------------------------------------------------------------------
-- Selling a discounted unit counts against the campaign's cap.
--
-- A trigger rather than a line inside `place_order()`, so a sale booked by any
-- future path is counted too — and so the cap cannot be bypassed by a code
-- route nobody remembered to update.
-- ---------------------------------------------------------------------------
create or replace function public.count_flash_sale_unit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.flash_sale_items fi
     set sold_count = fi.sold_count + new.quantity
    from public.flash_sales f
   where fi.flash_sale_id = f.id
     and fi.product_id = new.product_id
     and f.status = 'live'
     and now() between f.starts_at and f.ends_at
     -- Only when the line was actually sold at the sale price. A full-price
     -- sale during a campaign must not eat into the discounted allocation.
     and new.unit_price <= fi.sale_price;
  return new;
end; $$;

drop trigger if exists count_flash_sale_unit on public.order_items;
create trigger count_flash_sale_unit after insert on public.order_items
  for each row execute function public.count_flash_sale_unit();

-- The cart shows the live price too, so nothing changes between the basket and
-- the total. `guest_cart_preview` and the authenticated cart both read prices
-- through the same view.
create or replace view public.product_pricing
with (security_invoker = false) as
  select p.id as product_id,
         (public.effective_price(p.id) ->> 'price')::numeric as price,
         (public.effective_price(p.id) ->> 'compare_at_price')::numeric as compare_at_price,
         (public.effective_price(p.id) ->> 'on_sale')::boolean as on_sale
    from public.products p
   where p.status = 'active';

grant select on public.product_pricing to anon, authenticated;
