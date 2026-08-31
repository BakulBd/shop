-- ============================================================================
-- Bazario — 0014 · Discovery, recommendations and integrity hardening
-- ============================================================================
-- Adds the recommendation surfaces the storefront needs, makes search
-- typo-tolerant, lets a guest cart merge into a real one at sign-in, and
-- closes the index / trigger gaps found in the production audit.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Missing foreign-key indexes.
--    Postgres does not create these automatically, so every one of them was a
--    sequential scan on delete or on the RLS policies that join through them.
-- ---------------------------------------------------------------------------
create index if not exists admin_permissions_granted_by_idx on public.admin_permissions (granted_by);
create index if not exists applications_reviewed_by_idx     on public.shopkeeper_applications (reviewed_by);
create index if not exists shops_application_idx            on public.shops (application_id);
create index if not exists shops_approved_by_idx            on public.shops (approved_by);
create index if not exists inventory_movements_variant_idx  on public.inventory_movements (variant_id);
create index if not exists inventory_movements_actor_idx    on public.inventory_movements (created_by);
create index if not exists coupons_created_by_idx           on public.coupons (created_by);
create index if not exists coupon_redemptions_order_idx     on public.coupon_redemptions (order_id);
create index if not exists orders_coupon_idx                on public.orders (coupon_id);
create index if not exists order_items_variant_idx          on public.order_items (variant_id);
create index if not exists order_events_actor_idx           on public.order_events (actor_id);
create index if not exists order_events_order_shop_idx      on public.order_events (order_shop_id);
create index if not exists reviews_moderated_by_idx         on public.reviews (moderated_by);
create index if not exists banners_created_by_idx           on public.banners (created_by);
create index if not exists reports_reporter_idx             on public.reports (reporter_id);
create index if not exists reports_reviewed_by_idx          on public.reports (reviewed_by);
create index if not exists settings_updated_by_idx          on public.settings (updated_by);
create index if not exists stock_alerts_variant_idx         on public.stock_alerts (variant_id);

-- `settings` has an updated_at column but was never given the trigger, so the
-- admin UI showed a stale "last changed" value.
drop trigger if exists set_updated_at on public.settings;
create trigger set_updated_at before update on public.settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. Typo-tolerant search.
--    websearch_to_tsquery only matches whole lexemes, so "headphnes" returned
--    nothing. Fall back to trigram similarity, and rank exact matches first.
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
  v_text  text   := nullif(btrim(coalesce(p_query, '')), '');
  v_q     tsquery := case when v_text is null then null
                          else websearch_to_tsquery('simple', v_text) end;
  v_limit int := least(greatest(coalesce(p_limit, 20), 1), 60);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
  -- Loose enough to forgive a transposed or dropped letter, tight enough that
  -- unrelated products do not surface.
  v_fuzz  real := 0.28;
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
           case
             when v_q is null then 0
             -- Full-text hits outrank fuzzy ones, which outrank tag matches.
             when p.search_vector @@ v_q then 1.0 + ts_rank(p.search_vector, v_q)
             else extensions.similarity(p.name, v_text)
           end as rank
      from public.products p
      join public.shops s on s.id = p.shop_id and s.status = 'active'
      left join public.categories c on c.id = p.category_id
     where p.status = 'active'
       and (
         v_text is null
         or p.search_vector @@ v_q
         or p.name ilike '%' || v_text || '%'
         or extensions.similarity(p.name, v_text) > v_fuzz
         or exists (select 1 from unnest(p.tags) t
                     where extensions.similarity(t, v_text) > v_fuzz)
       )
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

-- Suggestions get the same fuzzy treatment.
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
      where p.status = 'active'
        and (p.name ilike '%' || v_q || '%' or extensions.similarity(p.name, v_q) > 0.28)
      order by (p.name ilike v_q || '%') desc, extensions.similarity(p.name, v_q) desc, p.sold_count desc
      limit greatest(p_limit - 3, 1))
    union all
    (select 'category'::text, c.name, c.slug, c.image_url
       from public.categories c
      where c.status = 'active'
        and (c.name ilike '%' || v_q || '%' or extensions.similarity(c.name, v_q) > 0.3)
      limit 2)
    union all
    (select 'shop'::text, s.name, s.slug, s.logo_url
       from public.shops s
      where s.status = 'active'
        and (s.name ilike '%' || v_q || '%' or extensions.similarity(s.name, v_q) > 0.3)
      limit 1);
end; $$;

grant execute on function public.search_suggestions(text, integer) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. product_cards — one shape for every recommendation rail, so the storefront
--    never has to re-derive the primary image or shop name per surface.
-- ---------------------------------------------------------------------------
create or replace function public.product_cards(p_ids uuid[])
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) from (
    select p.id, p.name, p.slug, p.price, p.compare_at_price, p.rating_average,
           p.rating_count, p.sold_count, p.stock_quantity, p.featured,
           s.name as shop_name, s.slug as shop_slug,
           (select pi.image_url from public.product_images pi
             where pi.product_id = p.id order by pi.is_primary desc, pi.sort_order limit 1) as image_url,
           array_position(p_ids, p.id) as ord
      from public.products p
      join public.shops s on s.id = p.shop_id and s.status = 'active'
     where p.id = any (p_ids) and p.status = 'active'
     order by array_position(p_ids, p.id)
  ) t;
$$;
grant execute on function public.product_cards(uuid[]) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Frequently bought together.
--    Real co-purchase pairs from order_items, ranked by how often they appear
--    in the same order. Aggregate data only — no user is identifiable from it.
-- ---------------------------------------------------------------------------
create or replace function public.frequently_bought_together(
  p_product_id uuid, p_limit integer default 3)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(row_to_json(t) order by t.together desc), '[]'::jsonb) from (
    select p.id, p.name, p.slug, p.price, p.compare_at_price, p.rating_average,
           p.rating_count, p.stock_quantity, p.has_variants,
           s.name as shop_name, s.slug as shop_slug,
           (select pi.image_url from public.product_images pi
             where pi.product_id = p.id order by pi.is_primary desc, pi.sort_order limit 1) as image_url,
           count(*)::int as together
      from public.order_items a
      join public.order_items b on b.order_id = a.order_id and b.product_id <> a.product_id
      join public.products p on p.id = b.product_id and p.status = 'active'
      join public.shops s on s.id = p.shop_id and s.status = 'active'
     where a.product_id = p_product_id
     group by p.id, p.name, p.slug, p.price, p.compare_at_price, p.rating_average,
              p.rating_count, p.stock_quantity, p.has_variants, s.name, s.slug
     order by together desc
     limit greatest(p_limit, 1)
  ) t;
$$;
grant execute on function public.frequently_bought_together(uuid, integer) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Personalised suggestions.
--    Derived from the caller's OWN cart and wishlist categories only — never
--    from anyone else's behaviour, and never returning another user's data.
-- ---------------------------------------------------------------------------
create or replace function public.recommended_for_me(p_limit integer default 10)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_categories uuid[]; v_seen uuid[];
begin
  if v_uid is null then
    -- Signed out: fall back to what is genuinely popular.
    return public.product_rail('trending', p_limit);
  end if;

  select array_agg(distinct p.category_id) filter (where p.category_id is not null),
         array_agg(distinct p.id)
    into v_categories, v_seen
    from public.products p
   where p.id in (
     select ci.product_id from public.cart_items ci
       join public.carts c on c.id = ci.cart_id where c.user_id = v_uid
     union
     select wi.product_id from public.wishlist_items wi
       join public.wishlists w on w.id = wi.wishlist_id where w.user_id = v_uid
     union
     select oi.product_id from public.order_items oi
       join public.orders o on o.id = oi.order_id where o.user_id = v_uid
   );

  if v_categories is null or array_length(v_categories, 1) is null then
    return public.product_rail('trending', p_limit);
  end if;

  return coalesce((
    select jsonb_agg(row_to_json(t)) from (
      select p.id, p.name, p.slug, p.price, p.compare_at_price, p.rating_average,
             p.rating_count, p.sold_count, p.stock_quantity, p.featured,
             s.name as shop_name, s.slug as shop_slug,
             (select pi.image_url from public.product_images pi
               where pi.product_id = p.id order by pi.is_primary desc, pi.sort_order limit 1) as image_url
        from public.products p
        join public.shops s on s.id = p.shop_id and s.status = 'active'
       where p.status = 'active'
         and p.category_id = any (v_categories)
         and not (p.id = any (coalesce(v_seen, '{}')))
       order by p.rating_average desc, p.sold_count desc
       limit greatest(p_limit, 1)
    ) t), '[]'::jsonb);
end; $$;
grant execute on function public.recommended_for_me(integer) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Guest cart merge.
--    A visitor can fill a cart before signing in; this folds it into their real
--    cart on first authenticated load, re-validating every line server-side.
--    Quantities are summed and clamped to available stock rather than rejected,
--    so a returning shopper never loses their basket to an error.
-- ---------------------------------------------------------------------------
create or replace function public.merge_guest_cart(p_items jsonb)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_cart_id uuid;
  v_item    jsonb;
  v_product uuid;
  v_variant uuid;
  v_qty     integer;
  v_price   numeric;
  v_stock   integer;
  v_track   boolean;
  v_back    boolean;
  v_has_var boolean;
  v_existing integer;
  v_merged  integer := 0;
  v_skipped integer := 0;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    return jsonb_build_object('merged', 0, 'skipped', 0);
  end if;

  v_cart_id := public.get_or_create_cart();

  for v_item in select * from jsonb_array_elements(p_items) limit 100
  loop
    begin
      v_product := (v_item ->> 'product_id')::uuid;
      v_variant := nullif(v_item ->> 'variant_id', '')::uuid;
      v_qty     := greatest(least(coalesce((v_item ->> 'quantity')::int, 1), 999), 1);
    exception when others then
      v_skipped := v_skipped + 1;
      continue;
    end;

    -- Silently drop anything that is no longer purchasable.
    if not public.product_is_public(v_product) then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    select price, stock_quantity, track_inventory, allow_backorder, has_variants
      into v_price, v_stock, v_track, v_back, v_has_var
      from public.products where id = v_product;

    if v_variant is not null then
      select pv.price, pv.stock_quantity into v_price, v_stock
        from public.product_variants pv
       where pv.id = v_variant and pv.product_id = v_product and pv.is_active;
      if not found then
        v_skipped := v_skipped + 1;
        continue;
      end if;
    elsif v_has_var then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    select quantity into v_existing from public.cart_items
     where cart_id = v_cart_id and product_id = v_product
       and variant_id is not distinct from v_variant;

    v_qty := coalesce(v_existing, 0) + v_qty;
    if v_track and not v_back then
      v_qty := least(v_qty, greatest(v_stock, 0));
    end if;

    if v_qty <= 0 then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    if v_existing is null then
      insert into public.cart_items (cart_id, product_id, variant_id, quantity, price_snapshot)
      values (v_cart_id, v_product, v_variant, v_qty, v_price);
    else
      update public.cart_items set quantity = v_qty, price_snapshot = v_price
       where cart_id = v_cart_id and product_id = v_product
         and variant_id is not distinct from v_variant;
    end if;

    v_merged := v_merged + 1;
  end loop;

  update public.carts set updated_at = now() where id = v_cart_id;

  return jsonb_build_object('merged', v_merged, 'skipped', v_skipped,
    'count', (select coalesce(sum(quantity), 0) from public.cart_items
               where cart_id = v_cart_id and not saved_for_later));
end; $$;
grant execute on function public.merge_guest_cart(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. "No results" fallback — something useful to show instead of a dead end.
-- ---------------------------------------------------------------------------
create or replace function public.search_fallback(p_limit integer default 8)
returns jsonb language sql stable security definer set search_path = '' as $$
  select public.product_rail('trending', p_limit);
$$;
grant execute on function public.search_fallback(integer) to anon, authenticated;
