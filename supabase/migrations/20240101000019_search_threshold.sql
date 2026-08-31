-- ============================================================================
-- Bazario — 0019 · Evidence-based fuzzy-search threshold
-- ============================================================================
-- 0.6 was a guess and it was too strict: "oxfrd" scored 0.500 against
-- "Everyday Oxford Shirt" and returned nothing.
--
-- Measured word_similarity() across the live catalogue:
--
--   genuine typos            unrelated queries
--   ------------------       -----------------------
--   oxfrd      0.500         shoes / headphones 0.167
--   erbuds     0.571         lamp  / shirt      0.000
--   headphnes  0.615         xyz   / stoneware  0.000
--   linnen     0.625         bag   / lamp       0.000
--   stonewre   0.667
--   ceramc     0.714
--   weekendr   0.778
--   coffe      0.833
--
-- There is a wide gap between 0.167 and 0.500, so 0.45 catches every real typo
-- while staying comfortably clear of every false positive. Re-measure if the
-- catalogue's naming style changes substantially.
-- ============================================================================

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
  v_text   text    := nullif(btrim(coalesce(p_query, '')), '');
  v_q      tsquery := case when v_text is null then null
                           else websearch_to_tsquery('simple', v_text) end;
  v_limit  int  := least(greatest(coalesce(p_limit, 20), 1), 60);
  v_offset int  := greatest(coalesce(p_offset, 0), 0);
  v_fuzz   real := 0.45;   -- see the header for how this was chosen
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
             when p.search_vector @@ v_q then 1.0 + ts_rank(p.search_vector, v_q)
             else extensions.word_similarity(v_text, p.name)
           end as rank
      from public.products p
      join public.shops s on s.id = p.shop_id and s.status = 'active'
      left join public.categories c on c.id = p.category_id
     where p.status = 'active'
       and (
         v_text is null
         or p.search_vector @@ v_q
         or p.name ilike '%' || v_text || '%'
         or extensions.word_similarity(v_text, p.name) > v_fuzz
         or extensions.word_similarity(v_text, coalesce(p.short_description, '')) > v_fuzz
         or exists (select 1 from unnest(p.tags) t
                     where extensions.word_similarity(v_text, t) > v_fuzz)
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

create or replace function public.search_suggestions(p_query text, p_limit integer default 8)
returns table (kind text, label text, slug text, image_url text)
language plpgsql stable security definer set search_path = ''
as $$
declare v_q text := btrim(coalesce(p_query, '')); v_fuzz real := 0.45;
begin
  if char_length(v_q) < 2 then return; end if;
  return query
    (select 'product'::text, p.name, p.slug,
            (select pi.image_url from public.product_images pi
              where pi.product_id = p.id order by pi.is_primary desc, pi.sort_order limit 1)
       from public.products p join public.shops s on s.id = p.shop_id and s.status = 'active'
      where p.status = 'active'
        and (p.name ilike '%' || v_q || '%'
             or extensions.word_similarity(v_q, p.name) > v_fuzz)
      order by (p.name ilike v_q || '%') desc,
               extensions.word_similarity(v_q, p.name) desc,
               p.sold_count desc
      limit greatest(p_limit - 3, 1))
    union all
    (select 'category'::text, c.name, c.slug, c.image_url
       from public.categories c
      where c.status = 'active'
        and (c.name ilike '%' || v_q || '%' or extensions.word_similarity(v_q, c.name) > v_fuzz)
      limit 2)
    union all
    (select 'shop'::text, s.name, s.slug, s.logo_url
       from public.shops s
      where s.status = 'active'
        and (s.name ilike '%' || v_q || '%' or extensions.word_similarity(v_q, s.name) > v_fuzz)
      limit 1);
end; $$;

grant execute on function public.search_suggestions(text, integer) to anon, authenticated;
