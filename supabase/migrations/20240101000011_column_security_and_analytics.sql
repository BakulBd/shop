-- ============================================================================
-- Bazario — 0011 · Column-level secrecy + analytics
-- ============================================================================

-- ---------------------------------------------------------------------------
-- COST PRICE IS VENDOR-PRIVATE.
-- RLS filters rows, not columns — an active product is readable by everyone,
-- so `cost_price` has to be removed at the column-grant level and re-exposed
-- only through an ownership-checked view.
--
-- Consequence: application queries must always list columns explicitly.
-- `src/lib/queries/columns.ts` holds the shared column lists.
-- ---------------------------------------------------------------------------
revoke select on public.products from anon, authenticated;
grant select (
  id, shop_id, category_id, name, slug, short_description, description, sku, barcode,
  price, compare_at_price, currency, stock_quantity, low_stock_threshold,
  track_inventory, allow_backorder, weight_grams, status, rejection_reason, featured,
  has_variants, tags, attributes, meta_title, meta_description, rating_average,
  rating_count, sold_count, view_count, published_at, created_at, updated_at
) on public.products to anon, authenticated;

revoke select on public.product_variants from anon, authenticated;
grant select (
  id, product_id, name, sku, price, compare_at_price, stock_quantity, attributes,
  image_url, storage_path, sort_order, is_active, created_at, updated_at
) on public.product_variants to anon, authenticated;

-- Owner/admin-only projection that *does* include margin data.
create or replace view public.vendor_products
with (security_invoker = false) as
  select p.*
    from public.products p
   where public.owns_shop(p.shop_id) or public.has_permission('products.read');
grant select on public.vendor_products to authenticated;

create or replace view public.vendor_product_variants
with (security_invoker = false) as
  select v.*
    from public.product_variants v
   where public.owns_product(v.product_id) or public.has_permission('products.read');
grant select on public.vendor_product_variants to authenticated;

-- ---------------------------------------------------------------------------
-- Platform analytics (admin). All aggregation happens in SQL — the browser
-- never downloads raw order rows to add them up.
-- ---------------------------------------------------------------------------
create or replace function public.admin_dashboard_stats(
  p_from timestamptz default now() - interval '30 days',
  p_to   timestamptz default now())
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v jsonb;
begin
  if not public.has_permission('analytics.read') then
    raise exception 'You do not have permission to view analytics.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'revenue', coalesce((
      select sum(total) from public.orders
       where created_at between p_from and p_to
         and order_status not in ('cancelled','refunded')), 0),
    'orders', (select count(*) from public.orders where created_at between p_from and p_to),
    'average_order_value', coalesce((
      select round(avg(total), 2) from public.orders
       where created_at between p_from and p_to
         and order_status not in ('cancelled','refunded')), 0),
    'pending_orders', (select count(*) from public.orders where order_status = 'pending'),
    'total_users', (select count(*) from public.profiles),
    'new_users', (select count(*) from public.profiles where created_at between p_from and p_to),
    'active_users', (select count(*) from public.profiles where status = 'active'),
    'total_shops', (select count(*) from public.shops),
    'active_shops', (select count(*) from public.shops where status = 'active'),
    'pending_applications', (select count(*) from public.shopkeeper_applications
                              where status in ('pending','more_info_requested')),
    'total_products', (select count(*) from public.products),
    'active_products', (select count(*) from public.products where status = 'active'),
    'pending_products', (select count(*) from public.products where status = 'pending_review'),
    'low_stock_products', (select count(*) from public.products
                            where track_inventory and stock_quantity <= low_stock_threshold
                              and status = 'active'),
    'pending_reviews', (select count(*) from public.reviews where status = 'pending'),
    'open_reports', (select count(*) from public.reports where status in ('open','reviewing'))
  ) into v;
  return v;
end; $$;

create or replace function public.admin_sales_series(
  p_from timestamptz default now() - interval '30 days',
  p_to   timestamptz default now())
returns table (bucket date, revenue numeric, orders bigint)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.has_permission('analytics.read') then
    raise exception 'You do not have permission to view analytics.' using errcode = '42501';
  end if;
  return query
    select d::date as bucket,
           coalesce(sum(o.total), 0)::numeric as revenue,
           count(o.id) as orders
      from generate_series(date_trunc('day', p_from), date_trunc('day', p_to), interval '1 day') d
      left join public.orders o
        on date_trunc('day', o.created_at) = d
       and o.order_status not in ('cancelled','refunded')
     group by d order by d;
end; $$;

create or replace function public.admin_top_products(
  p_from timestamptz default now() - interval '30 days',
  p_to   timestamptz default now(),
  p_limit integer default 10)
returns table (product_id uuid, name text, shop_name text, units bigint, revenue numeric)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.has_permission('analytics.read') then
    raise exception 'You do not have permission to view analytics.' using errcode = '42501';
  end if;
  return query
    select oi.product_id, max(oi.product_name_snapshot), max(oi.shop_name_snapshot),
           sum(oi.quantity)::bigint, sum(oi.subtotal)::numeric
      from public.order_items oi
      join public.orders o on o.id = oi.order_id
     where o.created_at between p_from and p_to
       and o.order_status not in ('cancelled','refunded')
     group by oi.product_id
     order by 5 desc
     limit greatest(p_limit, 1);
end; $$;

create or replace function public.admin_top_shops(
  p_from timestamptz default now() - interval '30 days',
  p_to   timestamptz default now(),
  p_limit integer default 10)
returns table (shop_id uuid, name text, orders bigint, revenue numeric)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.has_permission('analytics.read') then
    raise exception 'You do not have permission to view analytics.' using errcode = '42501';
  end if;
  return query
    select os.shop_id, max(s.name), count(distinct os.order_id)::bigint, sum(os.total)::numeric
      from public.order_shops os
      join public.shops s on s.id = os.shop_id
     where os.created_at between p_from and p_to
       and os.status not in ('cancelled','refunded')
     group by os.shop_id order by 4 desc limit greatest(p_limit, 1);
end; $$;

-- ---------------------------------------------------------------------------
-- Vendor analytics — always scoped to the caller's own shop.
-- ---------------------------------------------------------------------------
create or replace function public.vendor_dashboard_stats(
  p_from timestamptz default now() - interval '30 days',
  p_to   timestamptz default now())
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_shop uuid := public.my_shop_id(); v jsonb;
begin
  if v_shop is null then
    raise exception 'You do not have a shop yet.' using errcode = 'P0002';
  end if;

  select jsonb_build_object(
    'shop_id', v_shop,
    'revenue', coalesce((select sum(os.total) from public.order_shops os
                          where os.shop_id = v_shop and os.created_at between p_from and p_to
                            and os.status not in ('cancelled','refunded')), 0),
    'lifetime_revenue', coalesce((select sum(os.total) from public.order_shops os
                          where os.shop_id = v_shop and os.status not in ('cancelled','refunded')), 0),
    'orders', (select count(*) from public.order_shops os
                where os.shop_id = v_shop and os.created_at between p_from and p_to),
    'units_sold', coalesce((select sum(oi.quantity) from public.order_items oi
                             join public.order_shops os on os.id = oi.order_shop_id
                            where oi.shop_id = v_shop and oi.created_at between p_from and p_to
                              and os.status not in ('cancelled','refunded')), 0),
    'average_order_value', coalesce((select round(avg(os.total), 2) from public.order_shops os
                where os.shop_id = v_shop and os.created_at between p_from and p_to
                  and os.status not in ('cancelled','refunded')), 0),
    'pending_orders', (select count(*) from public.order_shops
                        where shop_id = v_shop and status in ('pending','confirmed','processing','packed')),
    'total_products', (select count(*) from public.products where shop_id = v_shop),
    'active_products', (select count(*) from public.products where shop_id = v_shop and status = 'active'),
    'draft_products', (select count(*) from public.products where shop_id = v_shop and status = 'draft'),
    'low_stock', (select count(*) from public.products
                   where shop_id = v_shop and track_inventory
                     and stock_quantity <= low_stock_threshold and status = 'active'),
    'out_of_stock', (select count(*) from public.products
                      where shop_id = v_shop and track_inventory and stock_quantity = 0),
    'rating', coalesce((select rating_average from public.shops where id = v_shop), 0),
    'rating_count', coalesce((select rating_count from public.shops where id = v_shop), 0),
    'customers', (select count(distinct o.user_id) from public.orders o
                   join public.order_shops os on os.order_id = o.id where os.shop_id = v_shop)
  ) into v;
  return v;
end; $$;

create or replace function public.vendor_sales_series(
  p_from timestamptz default now() - interval '30 days',
  p_to   timestamptz default now())
returns table (bucket date, revenue numeric, orders bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare v_shop uuid := public.my_shop_id();
begin
  if v_shop is null then return; end if;
  return query
    select d::date, coalesce(sum(os.total), 0)::numeric, count(os.id)
      from generate_series(date_trunc('day', p_from), date_trunc('day', p_to), interval '1 day') d
      left join public.order_shops os
        on date_trunc('day', os.created_at) = d and os.shop_id = v_shop
       and os.status not in ('cancelled','refunded')
     group by d order by d;
end; $$;

create or replace function public.vendor_top_products(
  p_from timestamptz default now() - interval '30 days',
  p_to   timestamptz default now(),
  p_limit integer default 10)
returns table (product_id uuid, name text, units bigint, revenue numeric)
language plpgsql stable security definer set search_path = ''
as $$
declare v_shop uuid := public.my_shop_id();
begin
  if v_shop is null then return; end if;
  return query
    select oi.product_id, max(oi.product_name_snapshot), sum(oi.quantity)::bigint, sum(oi.subtotal)::numeric
      from public.order_items oi
      join public.order_shops os on os.id = oi.order_shop_id
     where oi.shop_id = v_shop and oi.created_at between p_from and p_to
       and os.status not in ('cancelled','refunded')
     group by oi.product_id order by 4 desc limit greatest(p_limit, 1);
end; $$;

-- Distinct customers of a shop, with aggregate spend — no cross-shop leakage.
create or replace function public.vendor_customers(p_limit integer default 50, p_offset integer default 0)
returns table (user_id uuid, full_name text, orders bigint, total_spent numeric, last_order timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
declare v_shop uuid := public.my_shop_id();
begin
  if v_shop is null then return; end if;
  return query
    select o.user_id,
           coalesce(o.shipping_address_snapshot ->> 'full_name', 'Customer'),
           count(distinct o.id)::bigint,
           sum(os.total)::numeric,
           max(o.created_at)
      from public.order_shops os
      join public.orders o on o.id = os.order_id
     where os.shop_id = v_shop and os.status not in ('cancelled')
     group by o.user_id, o.shipping_address_snapshot ->> 'full_name'
     order by 4 desc
     limit greatest(p_limit, 1) offset greatest(p_offset, 0);
end; $$;

grant execute on function
  public.admin_dashboard_stats(timestamptz, timestamptz),
  public.admin_sales_series(timestamptz, timestamptz),
  public.admin_top_products(timestamptz, timestamptz, integer),
  public.admin_top_shops(timestamptz, timestamptz, integer),
  public.vendor_dashboard_stats(timestamptz, timestamptz),
  public.vendor_sales_series(timestamptz, timestamptz),
  public.vendor_top_products(timestamptz, timestamptz, integer),
  public.vendor_customers(integer, integer)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Storefront search. Ranked full-text + trigram fallback, filtered, sorted and
-- paginated entirely in Postgres.
-- ---------------------------------------------------------------------------
create or replace function public.search_products(
  p_query        text default null,
  p_category_ids uuid[] default null,
  p_shop_ids     uuid[] default null,
  p_min_price    numeric default null,
  p_max_price    numeric default null,
  p_min_rating   numeric default null,
  p_in_stock     boolean default null,
  p_on_sale      boolean default null,
  p_featured     boolean default null,
  p_sort         text default 'relevance',
  p_limit        integer default 20,
  p_offset       integer default 0)
returns table (
  id uuid, name text, slug text, price numeric, compare_at_price numeric,
  rating_average numeric, rating_count integer, sold_count integer,
  stock_quantity integer, featured boolean, created_at timestamptz,
  shop_id uuid, shop_name text, shop_slug text,
  category_id uuid, category_name text, category_slug text,
  image_url text, total_count bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_q tsquery := case when nullif(btrim(coalesce(p_query, '')), '') is null then null
                      else websearch_to_tsquery('simple', btrim(p_query)) end;
  v_limit int := least(greatest(coalesce(p_limit, 20), 1), 60);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
begin
  return query
  with base as (
    select p.id, p.name, p.slug, p.price, p.compare_at_price, p.rating_average,
           p.rating_count, p.sold_count, p.stock_quantity, p.featured, p.created_at,
           p.published_at, p.shop_id, s.name as shop_name, s.slug as shop_slug,
           p.category_id, c.name as category_name, c.slug as category_slug,
           (select pi.image_url from public.product_images pi
             where pi.product_id = p.id
             order by pi.is_primary desc, pi.sort_order limit 1) as image_url,
           case when v_q is null then 0 else ts_rank(p.search_vector, v_q) end as rank
      from public.products p
      join public.shops s on s.id = p.shop_id and s.status = 'active'
      left join public.categories c on c.id = p.category_id
     where p.status = 'active'
       and (v_q is null or p.search_vector @@ v_q or p.name ilike '%' || btrim(p_query) || '%')
       and (p_category_ids is null or p.category_id = any (p_category_ids))
       and (p_shop_ids is null or p.shop_id = any (p_shop_ids))
       and (p_min_price is null or p.price >= p_min_price)
       and (p_max_price is null or p.price <= p_max_price)
       and (p_min_rating is null or p.rating_average >= p_min_rating)
       and (p_in_stock is not true or p.stock_quantity > 0 or not p.track_inventory)
       and (p_on_sale is not true or (p.compare_at_price is not null and p.compare_at_price > p.price))
       and (p_featured is not true or p.featured)
  ), counted as (select count(*) as n from base)
  select b.id, b.name, b.slug, b.price, b.compare_at_price, b.rating_average,
         b.rating_count, b.sold_count, b.stock_quantity, b.featured, b.created_at,
         b.shop_id, b.shop_name, b.shop_slug, b.category_id, b.category_name,
         b.category_slug, b.image_url, counted.n
    from base b cross join counted
   order by
     case when p_sort = 'price_asc'  then b.price end asc nulls last,
     case when p_sort = 'price_desc' then b.price end desc nulls last,
     case when p_sort = 'rating'     then b.rating_average end desc nulls last,
     case when p_sort = 'popular'    then b.sold_count end desc nulls last,
     case when p_sort = 'newest'     then coalesce(b.published_at, b.created_at) end desc nulls last,
     case when p_sort = 'discount'   then
       coalesce((b.compare_at_price - b.price) / nullif(b.compare_at_price, 0), 0) end desc nulls last,
     b.rank desc, b.sold_count desc, b.created_at desc
   limit v_limit offset v_offset;
end; $$;

grant execute on function public.search_products(
  text, uuid[], uuid[], numeric, numeric, numeric, boolean, boolean, boolean, text, integer, integer)
  to anon, authenticated;

-- Search-as-you-type suggestions.
create or replace function public.search_suggestions(p_query text, p_limit integer default 8)
returns table (kind text, label text, slug text, image_url text)
language plpgsql stable security definer set search_path = ''
as $$
declare v_q text := btrim(coalesce(p_query, ''));
begin
  if char_length(v_q) < 2 then return; end if;
  return query
    (select 'product'::text, p.name, p.slug,
            (select pi.image_url from public.product_images pi
              where pi.product_id = p.id order by pi.is_primary desc, pi.sort_order limit 1)
       from public.products p join public.shops s on s.id = p.shop_id and s.status = 'active'
      where p.status = 'active' and p.name ilike '%' || v_q || '%'
      order by p.sold_count desc limit greatest(p_limit - 3, 1))
    union all
    (select 'category'::text, c.name, c.slug, c.image_url
       from public.categories c
      where c.status = 'active' and c.name ilike '%' || v_q || '%' limit 2)
    union all
    (select 'shop'::text, s.name, s.slug, s.logo_url
       from public.shops s
      where s.status = 'active' and s.name ilike '%' || v_q || '%' limit 1);
end; $$;

grant execute on function public.search_suggestions(text, integer) to anon, authenticated;
