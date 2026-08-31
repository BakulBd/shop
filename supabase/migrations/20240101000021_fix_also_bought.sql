-- ============================================================================
-- Bazario — 0021 · Fix ambiguous column in also_bought()
-- ============================================================================
-- `RETURNS TABLE (id uuid, ...)` declares `id` as an OUT parameter, so the
-- unqualified `where id = p_product_id` in the same-category subquery was
-- ambiguous between that parameter and products.id. Postgres raised
-- "column reference \"id\" is ambiguous" at runtime, the query layer logged it
-- and returned an empty list, and the "Customers also bought" rail silently
-- never rendered.
--
-- Every reference is now table-qualified. The same class of bug is why all the
-- RETURNS TABLE functions in this schema qualify their columns.
-- ============================================================================

create or replace function public.also_bought(p_product_id uuid, p_limit integer default 8)
returns table (id uuid, name text, slug text, price numeric, compare_at_price numeric,
               rating_average numeric, rating_count integer, image_url text,
               shop_name text, shop_slug text, score bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_category uuid;
begin
  -- Resolved up front so the subquery cannot collide with the OUT parameters.
  select pr.category_id into v_category
    from public.products pr where pr.id = p_product_id;

  return query
  with co as (
    select oi2.product_id, count(*)::bigint as score
      from public.order_items oi1
      join public.order_items oi2
        on oi2.order_id = oi1.order_id and oi2.product_id <> oi1.product_id
     where oi1.product_id = p_product_id
     group by oi2.product_id
  ),
  same_category as (
    select pc.id as product_id, 0::bigint as score
      from public.products pc
     where v_category is not null
       and pc.category_id = v_category
       and pc.id <> p_product_id
       and pc.status = 'active'
     limit 40
  ),
  merged as (
    select u.product_id, max(u.score) as score
      from (select * from co union all select * from same_category) u
     group by u.product_id
  )
  select p.id, p.name, p.slug, p.price, p.compare_at_price, p.rating_average, p.rating_count,
         (select pi.image_url from public.product_images pi where pi.product_id = p.id
           order by pi.is_primary desc, pi.sort_order limit 1),
         s.name, s.slug, m.score
    from merged m
    join public.products p on p.id = m.product_id and p.status = 'active'
    join public.shops s on s.id = p.shop_id and s.status = 'active'
   where p.id <> p_product_id
   order by m.score desc, p.sold_count desc, p.rating_average desc
   limit greatest(p_limit, 1);
end; $$;

grant execute on function public.also_bought(uuid, integer) to anon, authenticated;
