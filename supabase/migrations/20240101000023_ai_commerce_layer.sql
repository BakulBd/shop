-- ============================================================================
-- Bazario — 0023 · Machine-readable commerce + forecasting
-- ============================================================================
-- The catalogue has to be legible to three audiences at once: people, search
-- engines, and AI agents shopping on someone's behalf. This migration provides
-- the single canonical product representation all three are served from, plus
-- the analytics the vendor and admin assistants answer questions with.
--
-- Everything here is derived from data that is already public. There is no
-- endpoint below that can return another customer's data, a vendor's cost
-- price, or anything an anonymous browser could not already see.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- ai_product — the canonical machine-readable product document.
-- One shape, used by the AI API, the product feed and the JSON-LD on the page,
-- so a human, a crawler and an agent can never be told different things.
-- ---------------------------------------------------------------------------
create or replace function public.ai_product(p_id uuid default null, p_slug text default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_row record; v_delivery jsonb; v_orders jsonb; v_currency jsonb;
begin
  select p.*, s.name as shop_name, s.slug as shop_slug, s.rating_average as shop_rating,
         s.city as shop_city, s.country as shop_country, s.policies as shop_policies,
         c.name as category_name, c.slug as category_slug, c.path as category_path
    into v_row
    from public.products p
    join public.shops s on s.id = p.shop_id and s.status = 'active'
    left join public.categories c on c.id = p.category_id
   where p.status = 'active'
     and ((p_id is not null and p.id = p_id) or (p_slug is not null and p.slug = p_slug));

  if not found then return null; end if;

  select value into v_delivery from public.settings where key = 'delivery';
  select value into v_orders   from public.settings where key = 'orders';
  select value into v_currency from public.settings where key = 'currency';

  return jsonb_build_object(
    'id', v_row.id,
    'sku', v_row.sku,
    'name', v_row.name,
    'slug', v_row.slug,
    'url', '/products/' || v_row.slug,
    'description', coalesce(v_row.short_description, v_row.description),
    'full_description', v_row.description,
    'brand', v_row.shop_name,
    'category', jsonb_build_object(
      'name', v_row.category_name, 'slug', v_row.category_slug, 'path', v_row.category_path),
    'price', v_row.price,
    'compare_at_price', v_row.compare_at_price,
    'discount_percent', case
      when v_row.compare_at_price is not null and v_row.compare_at_price > v_row.price
      then round((v_row.compare_at_price - v_row.price) / v_row.compare_at_price * 100)
      else 0 end,
    'currency', coalesce(v_currency ->> 'code', v_row.currency),
    'availability', case
      when not v_row.track_inventory or v_row.allow_backorder then 'in_stock'
      when v_row.stock_quantity > 0 then 'in_stock'
      else 'out_of_stock' end,
    'stock', case when v_row.track_inventory then v_row.stock_quantity else null end,
    'rating', v_row.rating_average,
    'review_count', v_row.rating_count,
    'sold_count', v_row.sold_count,
    'tags', to_jsonb(v_row.tags),
    'specifications', v_row.attributes,
    'images', coalesce((
      select jsonb_agg(pi.image_url order by pi.is_primary desc, pi.sort_order)
        from public.product_images pi where pi.product_id = v_row.id), '[]'::jsonb),
    'variants', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', pv.id, 'name', pv.name, 'sku', pv.sku, 'price', pv.price,
        'availability', case when pv.stock_quantity > 0 then 'in_stock' else 'out_of_stock' end,
        'stock', pv.stock_quantity, 'attributes', pv.attributes) order by pv.sort_order)
        from public.product_variants pv
       where pv.product_id = v_row.id and pv.is_active), '[]'::jsonb),
    'seller', jsonb_build_object(
      'name', v_row.shop_name, 'slug', v_row.shop_slug, 'url', '/shops/' || v_row.shop_slug,
      'rating', v_row.shop_rating, 'city', v_row.shop_city, 'country', v_row.shop_country),
    'shipping', jsonb_build_object(
      'fee', coalesce((v_delivery ->> 'flat_fee')::numeric, 0),
      'free_over', coalesce((v_delivery ->> 'free_over')::numeric, 0),
      'estimated_days', coalesce((v_delivery ->> 'estimated_days')::int, 3),
      'currency', coalesce(v_currency ->> 'code', 'BDT')),
    'return_policy', jsonb_build_object(
      'cancellable_while', coalesce(v_orders -> 'cancel_window_statuses', '[]'::jsonb),
      'description', 'Free cancellation until the shop marks the order as packed.',
      'shop_policy', coalesce(v_row.shop_policies, '{}'::jsonb)),
    'payment_methods', jsonb_build_array('cash_on_delivery'),
    'updated_at', v_row.updated_at
  );
end; $$;
grant execute on function public.ai_product(uuid, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- ai_search — the agent-facing search surface.
-- Reuses search_products() so an agent and a person get identical ranking; the
-- difference is only the shape of the response.
-- ---------------------------------------------------------------------------
create or replace function public.ai_search(
  p_query text default null,
  p_min_price numeric default null,
  p_max_price numeric default null,
  p_min_rating numeric default null,
  p_in_stock boolean default null,
  p_category text default null,
  p_shop text default null,
  p_sort text default 'relevance',
  p_limit integer default 10)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_category_ids uuid[];
  v_shop_ids uuid[];
  v_rows jsonb;
  v_total bigint := 0;
begin
  if p_category is not null then
    select array_agg(c2.id) into v_category_ids
      from public.categories c1
      join public.categories c2 on c2.path like c1.path || '%'
     where c1.slug = p_category and c1.status = 'active';
  end if;

  if p_shop is not null then
    select array_agg(id) into v_shop_ids
      from public.shops where slug = p_shop and status = 'active';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id, 'name', r.name, 'slug', r.slug, 'url', '/products/' || r.slug,
           'price', r.price, 'compare_at_price', r.compare_at_price,
           'rating', r.rating_average, 'review_count', r.rating_count,
           'availability', case when r.stock_quantity > 0 then 'in_stock' else 'out_of_stock' end,
           'stock', r.stock_quantity, 'image', r.image_url,
           'seller', jsonb_build_object('name', r.shop_name, 'slug', r.shop_slug),
           'category', r.category_name)), '[]'::jsonb),
         coalesce(max(r.total_count), 0)
    into v_rows, v_total
    from public.search_products(
      p_query, v_category_ids, v_shop_ids, p_min_price, p_max_price, p_min_rating,
      p_in_stock, null, null, coalesce(p_sort, 'relevance'),
      least(greatest(coalesce(p_limit, 10), 1), 40), 0) r;

  return jsonb_build_object(
    'query', p_query,
    'filters', jsonb_strip_nulls(jsonb_build_object(
      'min_price', p_min_price, 'max_price', p_max_price, 'min_rating', p_min_rating,
      'in_stock', p_in_stock, 'category', p_category, 'shop', p_shop, 'sort', p_sort)),
    'total_matches', v_total,
    'returned', jsonb_array_length(v_rows),
    'results', v_rows);
end; $$;
grant execute on function public.ai_search(
  text, numeric, numeric, numeric, boolean, text, text, text, integer) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- ai_compare — a structured side-by-side, including the union of every
-- specification key so an agent can reason about differences directly.
-- ---------------------------------------------------------------------------
create or replace function public.ai_compare(p_ids uuid[])
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_products jsonb; v_keys text[];
begin
  select coalesce(jsonb_agg(public.ai_product(id) order by array_position(p_ids, id)), '[]'::jsonb)
    into v_products
    from unnest(p_ids[1:6]) as id
   where public.ai_product(id) is not null;

  select array_agg(distinct k) into v_keys
    from jsonb_array_elements(v_products) p,
         jsonb_object_keys(coalesce(p -> 'specifications', '{}'::jsonb)) k;

  return jsonb_build_object(
    'products', v_products,
    'specification_keys', to_jsonb(coalesce(v_keys, '{}')),
    'compared', jsonb_array_length(v_products));
end; $$;
grant execute on function public.ai_compare(uuid[]) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- ai_product_feed — a paged export for search engines, marketplaces, comparison
-- engines and AI shopping platforms.
-- ---------------------------------------------------------------------------
create or replace function public.ai_product_feed(
  p_limit integer default 200, p_offset integer default 0)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_items jsonb; v_total bigint;
begin
  select count(*) into v_total
    from public.products p join public.shops s on s.id = p.shop_id and s.status = 'active'
   where p.status = 'active';

  select coalesce(jsonb_agg(public.ai_product(t.id)), '[]'::jsonb) into v_items
    from (
      select p.id
        from public.products p
        join public.shops s on s.id = p.shop_id and s.status = 'active'
       where p.status = 'active'
       order by p.updated_at desc
       limit least(greatest(coalesce(p_limit, 200), 1), 500)
      offset greatest(coalesce(p_offset, 0), 0)
    ) t;

  return jsonb_build_object(
    'generated_at', now(),
    'total', v_total,
    'offset', greatest(coalesce(p_offset, 0), 0),
    'count', jsonb_array_length(v_items),
    'products', v_items);
end; $$;
grant execute on function public.ai_product_feed(integer, integer) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Predictive inventory.
-- Straight velocity arithmetic over real order lines — no model, no black box.
-- The output is explicitly labelled a forecast because that is what it is.
-- ---------------------------------------------------------------------------
create or replace function public.inventory_forecast(p_days integer default 30)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_shop uuid := public.my_shop_id();
begin
  if v_shop is null then
    raise exception 'You do not have a shop yet.' using errcode = 'P0002';
  end if;

  return coalesce((
    select jsonb_agg(row_to_json(t) order by t.days_of_stock nulls last) from (
      select p.id, p.name, p.slug, p.stock_quantity, p.low_stock_threshold,
             coalesce(sold.units, 0) as units_sold,
             round(coalesce(sold.units, 0)::numeric / greatest(p_days, 1), 2) as daily_velocity,
             case
               when coalesce(sold.units, 0) = 0 then null
               else floor(p.stock_quantity / (coalesce(sold.units, 0)::numeric / greatest(p_days, 1)))
             end as days_of_stock,
             case
               when coalesce(sold.units, 0) = 0 then 'no_recent_sales'
               when p.stock_quantity = 0 then 'out_of_stock'
               when p.stock_quantity / (coalesce(sold.units, 0)::numeric / greatest(p_days, 1)) < 7 then 'reorder_now'
               when p.stock_quantity / (coalesce(sold.units, 0)::numeric / greatest(p_days, 1)) < 21 then 'reorder_soon'
               else 'healthy'
             end as recommendation
        from public.products p
        left join lateral (
          select sum(oi.quantity) as units
            from public.order_items oi
            join public.order_shops os on os.id = oi.order_shop_id
           where oi.product_id = p.id
             and oi.created_at > now() - make_interval(days => greatest(p_days, 1))
             and os.status not in ('cancelled', 'refunded')
        ) sold on true
       where p.shop_id = v_shop and p.status = 'active' and p.track_inventory
       order by days_of_stock nulls last
       limit 100
    ) t), '[]'::jsonb);
end; $$;
grant execute on function public.inventory_forecast(integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Conversion funnel, from the event stream. This is what makes
-- "high traffic, low conversion" an answerable question.
-- ---------------------------------------------------------------------------
create or replace function public.shop_funnel(p_days integer default 30)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_shop uuid := public.my_shop_id(); v_from timestamptz;
begin
  if v_shop is null then
    raise exception 'You do not have a shop yet.' using errcode = 'P0002';
  end if;
  v_from := now() - make_interval(days => greatest(p_days, 1));

  return jsonb_build_object(
    'window_days', greatest(p_days, 1),
    'product_views', (select count(*) from public.commerce_events
                       where shop_id = v_shop and type = 'product.viewed' and created_at > v_from),
    'cart_adds', (select count(*) from public.commerce_events
                   where shop_id = v_shop and type = 'cart.item_added' and created_at > v_from),
    'orders', (select count(*) from public.order_shops
                where shop_id = v_shop and created_at > v_from),
    'units', coalesce((select sum(oi.quantity) from public.order_items oi
                        where oi.shop_id = v_shop and oi.created_at > v_from), 0),
    'products', coalesce((
      select jsonb_agg(row_to_json(t) order by t.views desc) from (
        select p.id, p.name, p.slug, p.stock_quantity,
               count(*) filter (where e.type = 'product.viewed') as views,
               count(*) filter (where e.type = 'cart.item_added') as cart_adds,
               coalesce((select sum(oi.quantity) from public.order_items oi
                          join public.order_shops os on os.id = oi.order_shop_id
                         where oi.product_id = p.id and oi.created_at > v_from
                           and os.status not in ('cancelled','refunded')), 0) as units_sold,
               case when count(*) filter (where e.type = 'product.viewed') > 0
                 then round(
                   coalesce((select sum(oi.quantity) from public.order_items oi
                              join public.order_shops os on os.id = oi.order_shop_id
                             where oi.product_id = p.id and oi.created_at > v_from
                               and os.status not in ('cancelled','refunded')), 0)::numeric
                   / count(*) filter (where e.type = 'product.viewed') * 100, 1)
                 else null end as conversion_percent
          from public.products p
          left join public.commerce_events e
            on e.entity_id = p.id and e.entity_type = 'product' and e.created_at > v_from
         where p.shop_id = v_shop and p.status = 'active'
         group by p.id, p.name, p.slug, p.stock_quantity
         order by views desc
         limit 30
      ) t), '[]'::jsonb));
end; $$;
grant execute on function public.shop_funnel(integer) to authenticated;

-- Platform-wide equivalent for the admin copilot.
create or replace function public.platform_funnel(p_days integer default 7)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_from timestamptz; v_prev timestamptz;
begin
  if not public.has_permission('analytics.read') then
    raise exception 'You do not have permission to view analytics.' using errcode = '42501';
  end if;
  v_from := now() - make_interval(days => greatest(p_days, 1));
  v_prev := v_from - make_interval(days => greatest(p_days, 1));

  return jsonb_build_object(
    'window_days', greatest(p_days, 1),
    'current', jsonb_build_object(
      'product_views', (select count(*) from public.commerce_events where type='product.viewed' and created_at > v_from),
      'searches',      (select count(*) from public.commerce_events where type='product.searched' and created_at > v_from),
      'no_results',    (select count(*) from public.commerce_events where type='search.no_results' and created_at > v_from),
      'cart_adds',     (select count(*) from public.commerce_events where type='cart.item_added' and created_at > v_from),
      'checkouts_started', (select count(*) from public.commerce_events where type='checkout.started' and created_at > v_from),
      'orders',        (select count(*) from public.orders where created_at > v_from),
      'revenue',       coalesce((select sum(total) from public.orders
                                  where created_at > v_from and order_status not in ('cancelled','refunded')), 0),
      'cancelled',     (select count(*) from public.orders where created_at > v_from and order_status = 'cancelled'),
      'payment_failures', (select count(*) from public.payments where created_at > v_from and status = 'failed')),
    'previous', jsonb_build_object(
      'orders',  (select count(*) from public.orders where created_at > v_prev and created_at <= v_from),
      'revenue', coalesce((select sum(total) from public.orders
                            where created_at > v_prev and created_at <= v_from
                              and order_status not in ('cancelled','refunded')), 0),
      'product_views', (select count(*) from public.commerce_events
                         where type='product.viewed' and created_at > v_prev and created_at <= v_from)),
    'abandoned_carts', (select count(*) from public.carts ct
                         where ct.updated_at < now() - interval '2 hours' and ct.recovered_at is null
                           and exists (select 1 from public.cart_items ci
                                        where ci.cart_id = ct.id and not ci.saved_for_later)),
    'out_of_stock_active', (select count(*) from public.products
                             where status='active' and track_inventory and stock_quantity = 0),
    'top_failed_searches', coalesce((
      select jsonb_agg(row_to_json(t)) from (
        select e.metadata ->> 'query' as query, count(*) as searches
          from public.commerce_events e
         where e.type = 'search.no_results' and e.created_at > v_from
           and e.metadata ->> 'query' is not null
         group by e.metadata ->> 'query' order by count(*) desc limit 10
      ) t), '[]'::jsonb));
end; $$;
grant execute on function public.platform_funnel(integer) to authenticated;
