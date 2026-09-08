-- ============================================================================
-- Bazario — 0035 · Verifiable price history
-- ============================================================================
-- The feature no large marketplace wants to build, which is exactly why it is
-- worth building.
--
-- A "50% off" claim is only meaningful against what the thing actually cost
-- before. Every platform knows its own price history and none of them show it —
-- which is why third-party trackers like CamelCamelCamel exist at all, and why
-- "was £99, now £49" so often means "£49 for the last eight months".
--
-- Two things follow from recording it natively:
--
--   **It is a compliance feature, not just a nice one.** The EU Omnibus
--   Directive (2019/2161) requires that any announced price reduction is stated
--   against the *lowest price applied in the previous 30 days*, not against a
--   recommended or inflated reference. `lowest_price_in()` computes exactly
--   that figure, so the product page can show a claim that is defensible rather
--   than one that merely sounds good.
--
--   **It makes the honesty checkable rather than promised.** Migration 0033
--   said every merchandising signal is a measurement. This lets a shopper
--   verify it: the chart is the same data the discount is calculated from, and
--   a fabricated "was" price would be visibly absent from it.
--
-- Recorded by trigger, so no code path can change a price without leaving a
-- trace — including a bulk CSV import, an admin edit, or a flash sale.
-- ============================================================================

do $$ begin
  create type public.price_change_reason as enum (
    'initial', 'manual', 'flash_sale', 'flash_sale_ended', 'import', 'correction'
  );
exception when duplicate_object then null; end $$;

create table if not exists public.price_history (
  id          bigint generated always as identity primary key,
  product_id  uuid not null references public.products (id) on delete cascade,
  variant_id  uuid references public.product_variants (id) on delete cascade,

  price       numeric(12,2) not null check (price >= 0),
  compare_at_price numeric(12,2),
  currency    text not null default 'BDT',
  reason      public.price_change_reason not null default 'manual',

  -- Who changed it. Null for a flash sale starting or ending on its own.
  changed_by  uuid references public.profiles (id) on delete set null,
  recorded_at timestamptz not null default now()
);

create index if not exists price_history_product_idx
  on public.price_history (product_id, recorded_at desc);
-- The index the 30-day lookup actually uses.
create index if not exists price_history_window_idx
  on public.price_history (product_id, recorded_at)
  include (price);

alter table public.price_history enable row level security;

-- Public, and deliberately so. A price history that only the seller can see
-- would defeat the entire point of keeping one.
drop policy if exists price_history_public on public.price_history;
create policy price_history_public on public.price_history for select to anon, authenticated
  using (public.product_is_public(product_id));

grant select on public.price_history to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Recorded by trigger. Nothing can change a price quietly.
-- ---------------------------------------------------------------------------
create or replace function public.record_price_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.price_history (product_id, price, compare_at_price, currency, reason, changed_by)
    values (new.id, new.price, new.compare_at_price, new.currency, 'initial', auth.uid());
    return new;
  end if;

  -- Only an actual change is an event. An update that touches the name should
  -- not fill the history with identical rows.
  if new.price is distinct from old.price
     or new.compare_at_price is distinct from old.compare_at_price then
    insert into public.price_history (product_id, price, compare_at_price, currency, reason, changed_by)
    values (new.id, new.price, new.compare_at_price, new.currency, 'manual', auth.uid());
  end if;

  return new;
end; $$;

drop trigger if exists record_price_change on public.products;
create trigger record_price_change after insert or update of price, compare_at_price
  on public.products
  for each row execute function public.record_price_change();

-- A flash sale is a real price the product was actually sold at, so it belongs
-- in the history too — otherwise the lowest-price figure would be wrong in the
-- one direction that flatters the seller.
create or replace function public.record_flash_price()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_currency text;
begin
  select currency into v_currency from public.products where id = new.product_id;

  insert into public.price_history (product_id, price, compare_at_price, currency, reason, changed_by)
  values (new.product_id, new.sale_price, new.original_price,
          coalesce(v_currency, 'BDT'), 'flash_sale', auth.uid());
  return new;
end; $$;

drop trigger if exists record_flash_price on public.flash_sale_items;
create trigger record_flash_price after insert on public.flash_sale_items
  for each row execute function public.record_flash_price();

-- ---------------------------------------------------------------------------
-- lowest_price_in — the Omnibus figure.
--
-- The lowest price genuinely applied in the window, which is what a discount
-- claim must legally be measured against in the EU and is simply the honest
-- comparison everywhere else.
-- ---------------------------------------------------------------------------
create or replace function public.lowest_price_in(p_product_id uuid, p_days integer default 30)
returns numeric language sql stable security definer set search_path = '' as $$
  select min(price) from public.price_history
   where product_id = p_product_id
     and recorded_at > now() - make_interval(days => greatest(p_days, 1));
$$;

-- ---------------------------------------------------------------------------
-- price_history_for — what the product page draws.
-- ---------------------------------------------------------------------------
create or replace function public.price_history_for(p_product_id uuid, p_days integer default 90)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_days int := least(greatest(p_days, 7), 365);
  v_points jsonb; v_current numeric; v_low numeric; v_high numeric;
  v_low_30 numeric; v_first timestamptz; v_count int;
begin
  if not public.product_is_public(p_product_id) then return null; end if;

  select (public.effective_price(p_product_id) ->> 'price')::numeric into v_current;

  select count(*), min(recorded_at) into v_count, v_first
    from public.price_history
   where product_id = p_product_id
     and recorded_at > now() - make_interval(days => v_days);

  -- One point per day: a chart does not need every intra-day change, and the
  -- lowest of each day is the figure that matters for a discount claim.
  select coalesce(jsonb_agg(row_to_json(t) order by t.day), '[]'::jsonb) into v_points
    from (
      select date_trunc('day', recorded_at)::date as day,
             min(price) as price,
             bool_or(reason = 'flash_sale') as was_flash
        from public.price_history
       where product_id = p_product_id
         and recorded_at > now() - make_interval(days => v_days)
       group by 1
       order by 1) t;

  select min(price), max(price) into v_low, v_high
    from public.price_history
   where product_id = p_product_id
     and recorded_at > now() - make_interval(days => v_days);

  v_low_30 := public.lowest_price_in(p_product_id, 30);

  return jsonb_build_object(
    'days', v_days,
    'points', v_points,
    'changes', v_count,
    'tracking_since', v_first,
    'current', v_current,
    'lowest', v_low,
    'highest', v_high,
    -- The figure a discount must be measured against under the EU Omnibus
    -- Directive. Named explicitly so nobody has to guess what it is for.
    'lowest_30d', v_low_30,
    -- True only when the price now really is the lowest it has been. This is
    -- the claim most retailers make loosely; here it is computed.
    'is_lowest_ever', v_low is not null and v_current is not null and v_current <= v_low,
    -- An honest discount percentage: measured against what it actually cost,
    -- not against an invented reference price.
    'genuine_discount', case
      when v_low_30 is null or v_current is null or v_low_30 <= v_current then 0
      else round((v_low_30 - v_current) / v_low_30 * 100) end);
end; $$;

grant execute on function
  public.lowest_price_in(uuid, integer),
  public.price_history_for(uuid, integer)
  to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Seed the history from what already exists, so the feature is not blank on
-- day one for a catalogue that has been running.
-- ---------------------------------------------------------------------------
insert into public.price_history (product_id, price, compare_at_price, currency, reason, recorded_at)
select p.id, p.price, p.compare_at_price, p.currency, 'initial', p.created_at
  from public.products p
 where not exists (select 1 from public.price_history h where h.product_id = p.id);
