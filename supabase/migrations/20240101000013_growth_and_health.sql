-- ============================================================================
-- Bazario — 0013 · Retention, recovery and platform health
-- ============================================================================
-- Abandoned-cart recovery, back-in-stock and price-drop alerts, co-purchase
-- recommendations, a keep-alive heartbeat and a system-health probe.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- job_runs — every scheduled job records itself here, which is what the admin
-- System Health page reads to prove the platform is actually running.
-- ---------------------------------------------------------------------------
create table if not exists public.job_runs (
  id          bigint generated always as identity primary key,
  job         text not null,
  status      text not null default 'success' check (status in ('success', 'failed', 'skipped')),
  message     text,
  meta        jsonb not null default '{}'::jsonb,
  duration_ms integer,
  created_at  timestamptz not null default now()
);
create index if not exists job_runs_job_idx on public.job_runs (job, created_at desc);

alter table public.job_runs enable row level security;
drop policy if exists job_runs_select on public.job_runs;
create policy job_runs_select on public.job_runs for select to authenticated
  using (public.has_permission('analytics.read'));
grant select on public.job_runs to authenticated;

-- ---------------------------------------------------------------------------
-- Abandoned-cart recovery
-- ---------------------------------------------------------------------------
alter table public.carts add column if not exists reminded_at timestamptz;
alter table public.carts add column if not exists reminder_count integer not null default 0;
alter table public.carts add column if not exists recovered_at timestamptz;

create index if not exists carts_abandoned_idx on public.carts (updated_at)
  where reminder_count < 2;

-- ---------------------------------------------------------------------------
-- stock_alerts — "email me when it is back". Turns a dead end into a sale.
-- ---------------------------------------------------------------------------
create table if not exists public.stock_alerts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  product_id  uuid not null references public.products (id) on delete cascade,
  variant_id  uuid references public.product_variants (id) on delete cascade,
  notified_at timestamptz,
  created_at  timestamptz not null default now()
);
create unique index if not exists stock_alerts_unique
  on public.stock_alerts (user_id, product_id, coalesce(variant_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index if not exists stock_alerts_product_idx on public.stock_alerts (product_id) where notified_at is null;

alter table public.stock_alerts enable row level security;
drop policy if exists stock_alerts_own on public.stock_alerts;
create policy stock_alerts_own on public.stock_alerts for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, delete on public.stock_alerts to authenticated;

-- Back in stock -> notify everyone waiting, once.
create or replace function public.notify_back_in_stock()
returns trigger language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  if old.stock_quantity > 0 or new.stock_quantity <= 0 then return new; end if;

  for a in
    select sa.id, sa.user_id from public.stock_alerts sa
     where sa.product_id = new.id and sa.notified_at is null
     limit 500
  loop
    perform public.notify_user(a.user_id, 'Back in stock',
      format('"%s" is available again. It sold out quickly last time.', new.name),
      'product', '/products/' || new.slug,
      jsonb_build_object('product_id', new.id, 'kind', 'back_in_stock'));
    update public.stock_alerts set notified_at = now() where id = a.id;
  end loop;
  return new;
end; $$;

drop trigger if exists notify_back_in_stock on public.products;
create trigger notify_back_in_stock
  after update of stock_quantity on public.products
  for each row execute function public.notify_back_in_stock();

-- ---------------------------------------------------------------------------
-- Price-drop alerts for wishlisted products.
-- ---------------------------------------------------------------------------
create or replace function public.notify_price_drop()
returns trigger language plpgsql security definer set search_path = '' as $$
declare w record; v_pct numeric;
begin
  if new.price >= old.price or old.price <= 0 then return new; end if;
  v_pct := round((old.price - new.price) / old.price * 100);
  if v_pct < 5 then return new; end if;   -- ignore rounding-level changes

  for w in
    select wl.user_id from public.wishlist_items wi
      join public.wishlists wl on wl.id = wi.wishlist_id
     where wi.product_id = new.id
     limit 500
  loop
    perform public.notify_user(w.user_id, format('Price drop — %s%% off', v_pct),
      format('"%s" is now cheaper than when you saved it.', new.name),
      'promotion', '/products/' || new.slug,
      jsonb_build_object('product_id', new.id, 'kind', 'price_drop',
                         'old_price', old.price, 'new_price', new.price));
  end loop;
  return new;
end; $$;

drop trigger if exists notify_price_drop on public.products;
create trigger notify_price_drop
  after update of price on public.products
  for each row execute function public.notify_price_drop();

-- ---------------------------------------------------------------------------
-- process_abandoned_carts — run on a schedule. Nudges shoppers who added
-- something and left, at most twice, never sooner than the idle window.
-- ---------------------------------------------------------------------------
create or replace function public.process_abandoned_carts(
  p_idle_minutes integer default 120,
  p_limit integer default 200)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  c record; v_count integer := 0; v_items integer; v_started timestamptz := clock_timestamp();
begin
  for c in
    select ct.id, ct.user_id, ct.reminder_count
      from public.carts ct
     where ct.updated_at < now() - make_interval(mins => greatest(p_idle_minutes, 15))
       and ct.reminder_count < 2
       and (ct.reminded_at is null or ct.reminded_at < now() - interval '24 hours')
       and exists (select 1 from public.cart_items ci
                    where ci.cart_id = ct.id and not ci.saved_for_later)
     order by ct.updated_at
     limit greatest(p_limit, 1)
  loop
    select coalesce(sum(quantity), 0) into v_items
      from public.cart_items where cart_id = c.id and not saved_for_later;

    perform public.notify_user(c.user_id,
      case when c.reminder_count = 0 then 'You left something behind'
           else 'Still thinking it over?' end,
      format('%s item%s %s waiting in your cart. Stock is not reserved.',
             v_items, case when v_items = 1 then '' else 's' end,
             case when v_items = 1 then 'is' else 'are' end),
      'promotion', '/cart',
      jsonb_build_object('kind', 'abandoned_cart', 'items', v_items));

    update public.carts
       set reminder_count = reminder_count + 1, reminded_at = now()
     where id = c.id;
    v_count := v_count + 1;
  end loop;

  insert into public.job_runs (job, status, message, meta, duration_ms)
  values ('abandoned_carts', 'success', format('%s reminder(s) sent', v_count),
          jsonb_build_object('reminders', v_count, 'idle_minutes', p_idle_minutes),
          (extract(epoch from clock_timestamp() - v_started) * 1000)::int);

  return jsonb_build_object('ok', true, 'reminders', v_count);
end; $$;

-- Mark a cart as recovered when its owner checks out (analytics for the funnel).
create or replace function public.mark_cart_recovered()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.carts
     set recovered_at = now(), reminder_count = 0, reminded_at = null
   where user_id = new.user_id and reminded_at is not null and recovered_at is null;
  return new;
end; $$;

drop trigger if exists mark_cart_recovered on public.orders;
create trigger mark_cart_recovered after insert on public.orders
  for each row execute function public.mark_cart_recovered();

-- ---------------------------------------------------------------------------
-- heartbeat — the keep-alive. A Supabase free project pauses after a week of
-- no activity; a cheap indexed read on a schedule keeps it awake and doubles
-- as an uptime signal for the admin dashboard.
-- ---------------------------------------------------------------------------
create or replace function public.heartbeat()
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare v_started timestamptz := clock_timestamp(); v_products int; v_ms int;
begin
  select count(*) into v_products from public.products where status = 'active';
  v_ms := (extract(epoch from clock_timestamp() - v_started) * 1000)::int;

  insert into public.job_runs (job, status, message, meta, duration_ms)
  values ('heartbeat', 'success', 'ok',
          jsonb_build_object('active_products', v_products), v_ms);

  -- Keep the log tidy: two weeks of history is plenty.
  delete from public.job_runs where created_at < now() - interval '14 days';

  return jsonb_build_object('ok', true, 'active_products', v_products, 'latency_ms', v_ms);
end; $$;

grant execute on function public.heartbeat(), public.process_abandoned_carts(integer, integer)
  to service_role;

-- ---------------------------------------------------------------------------
-- system_health — one query that answers "is everything actually working?"
-- Powers /admin/health.
-- ---------------------------------------------------------------------------
create or replace function public.system_health()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v jsonb; v_unprotected text[]; v_started timestamptz := clock_timestamp();
begin
  if not public.has_permission('analytics.read') then
    raise exception 'You do not have permission to view system health.' using errcode = '42501';
  end if;

  -- Any public table without RLS is a hole; surface it loudly.
  select coalesce(array_agg(c.relname order by c.relname), '{}')
    into v_unprotected
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;

  select jsonb_build_object(
    'checked_at', now(),
    'database', jsonb_build_object(
      'version', current_setting('server_version'),
      'size', pg_size_pretty(pg_database_size(current_database())),
      'latency_ms', (extract(epoch from clock_timestamp() - v_started) * 1000)::int),
    'rls', jsonb_build_object(
      'tables_total', (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
                        where n.nspname = 'public' and c.relkind = 'r'),
      'tables_protected', (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
                            where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity),
      'policies', (select count(*) from pg_policies where schemaname = 'public'),
      'unprotected_tables', to_jsonb(v_unprotected)),
    'storage', jsonb_build_object(
      'buckets', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', b.id, 'public', b.public, 'limit_mb', round(b.file_size_limit / 1048576.0, 1))
          order by b.id), '[]'::jsonb) from storage.buckets b)),
    'jobs', (select coalesce(jsonb_agg(j order by j->>'job'), '[]'::jsonb) from (
        select jsonb_build_object(
          'job', job, 'last_run', max(created_at),
          'runs_24h', count(*) filter (where created_at > now() - interval '24 hours'),
          'failures_24h', count(*) filter (where status = 'failed' and created_at > now() - interval '24 hours')
        ) as j
        from public.job_runs group by job) t),
    'queues', jsonb_build_object(
      'pending_applications', (select count(*) from public.shopkeeper_applications
                                where status in ('pending','more_info_requested')),
      'products_awaiting_review', (select count(*) from public.products where status = 'pending_review'),
      'reviews_awaiting_moderation', (select count(*) from public.reviews where status = 'pending'),
      'open_reports', (select count(*) from public.reports where status in ('open','reviewing')),
      'orders_awaiting_action', (select count(*) from public.order_shops
                                  where status in ('pending','confirmed'))),
    'catalogue', jsonb_build_object(
      'products_without_images', (select count(*) from public.products p
          where p.status = 'active'
            and not exists (select 1 from public.product_images i where i.product_id = p.id)),
      'products_out_of_stock', (select count(*) from public.products
          where status = 'active' and track_inventory and stock_quantity = 0),
      'products_low_stock', (select count(*) from public.products
          where status = 'active' and track_inventory
            and stock_quantity > 0 and stock_quantity <= low_stock_threshold),
      'shops_without_products', (select count(*) from public.shops s
          where s.status = 'active' and s.product_count = 0),
      'categories_empty', (select count(*) from public.categories c
          where c.status = 'active'
            and not exists (select 1 from public.products p
                             where p.category_id = c.id and p.status = 'active'))),
    'commerce', jsonb_build_object(
      'carts_active', (select count(*) from public.carts ct
          where exists (select 1 from public.cart_items ci where ci.cart_id = ct.id)),
      'carts_abandoned', (select count(*) from public.carts ct
          where ct.updated_at < now() - interval '2 hours' and ct.recovered_at is null
            and exists (select 1 from public.cart_items ci
                         where ci.cart_id = ct.id and not ci.saved_for_later)),
      'carts_recovered_30d', (select count(*) from public.carts
          where recovered_at > now() - interval '30 days'),
      'coupons_active', (select count(*) from public.coupons
          where status = 'active' and (expires_at is null or expires_at > now())))
  ) into v;

  return v;
end; $$;

grant execute on function public.system_health() to authenticated;

-- ---------------------------------------------------------------------------
-- Recommendations
-- ---------------------------------------------------------------------------

-- "Customers also bought" — real co-purchase data, falling back to the same
-- category so a brand-new catalogue still shows something sensible.
create or replace function public.also_bought(p_product_id uuid, p_limit integer default 8)
returns table (id uuid, name text, slug text, price numeric, compare_at_price numeric,
               rating_average numeric, rating_count integer, image_url text,
               shop_name text, shop_slug text, score bigint)
language plpgsql stable security definer set search_path = ''
as $$
begin
  return query
  with co as (
    select oi2.product_id, count(*)::bigint as score
      from public.order_items oi1
      join public.order_items oi2 on oi2.order_id = oi1.order_id and oi2.product_id <> oi1.product_id
     where oi1.product_id = p_product_id
     group by oi2.product_id
  ),
  same_category as (
    select p.id as product_id, 0::bigint as score
      from public.products p
     where p.category_id = (select category_id from public.products where id = p_product_id)
       and p.id <> p_product_id and p.status = 'active'
     limit 40
  ),
  merged as (
    select product_id, max(score) as score
      from (select * from co union all select * from same_category) u
     group by product_id
  )
  select p.id, p.name, p.slug, p.price, p.compare_at_price, p.rating_average, p.rating_count,
         (select pi.image_url from public.product_images pi where pi.product_id = p.id
           order by pi.is_primary desc, pi.sort_order limit 1),
         s.name, s.slug, m.score
    from merged m
    join public.products p on p.id = m.product_id and p.status = 'active'
    join public.shops s on s.id = p.shop_id and s.status = 'active'
   order by m.score desc, p.sold_count desc, p.rating_average desc
   limit greatest(p_limit, 1);
end; $$;

grant execute on function public.also_bought(uuid, integer) to anon, authenticated;

-- Homepage rails in a single round trip instead of five.
create or replace function public.storefront_rails(p_limit integer default 10)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  return jsonb_build_object(
    'featured', public.product_rail('featured', p_limit),
    'trending', public.product_rail('trending', p_limit),
    'new_arrivals', public.product_rail('newest', p_limit),
    'deals', public.product_rail('deals', p_limit),
    'top_rated', public.product_rail('top_rated', p_limit));
end; $$;

create or replace function public.product_rail(p_kind text, p_limit integer default 10)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg((to_jsonb(t) - 'ord') order by t.ord), '[]'::jsonb) from (
    select p.id, p.name, p.slug, p.price, p.compare_at_price, p.rating_average,
           p.rating_count, p.sold_count, p.stock_quantity, p.featured,
           s.name as shop_name, s.slug as shop_slug,
           (select pi.image_url from public.product_images pi where pi.product_id = p.id
             order by pi.is_primary desc, pi.sort_order limit 1) as image_url,
           row_number() over (
             order by
               case p_kind
                 when 'featured'  then (case when p.featured then 0 else 1 end)::numeric
                 when 'trending'  then -p.sold_count::numeric
                 when 'newest'    then -extract(epoch from coalesce(p.published_at, p.created_at))
                 when 'top_rated' then -(p.rating_average * least(p.rating_count, 20))
                 when 'deals'     then -coalesce(
                    (p.compare_at_price - p.price) / nullif(p.compare_at_price, 0), 0)
                 else -p.sold_count::numeric end,
               p.created_at desc) as ord
      from public.products p
      join public.shops s on s.id = p.shop_id and s.status = 'active'
     where p.status = 'active'
       and (p_kind <> 'featured' or p.featured)
       and (p_kind <> 'deals' or (p.compare_at_price is not null and p.compare_at_price > p.price))
     order by ord
     limit greatest(p_limit, 1)
  ) t;
$$;

grant execute on function public.storefront_rails(integer), public.product_rail(text, integer)
  to anon, authenticated;

-- ---------------------------------------------------------------------------
-- The migration runner's bookkeeping table is created outside the migration
-- stream, so lock it down here rather than leaving one unprotected table.
-- ---------------------------------------------------------------------------
do $$
begin
  if to_regclass('public._bazario_migrations') is not null then
    execute 'alter table public._bazario_migrations enable row level security';
    execute 'revoke all on public._bazario_migrations from anon, authenticated';
  end if;
end $$;
