-- ============================================================================
-- Bazario — 0020 · Honest fallback for the bundle slot
-- ============================================================================
-- A brand-new marketplace has no co-purchase history, so
-- frequently_bought_together() returned nothing and the slot silently
-- disappeared — the single most valuable position on a product page, wasted
-- for every store until its first repeat basket.
--
-- It now falls back to the same category, then the same shop, and reports which
-- source was used so the interface can label it truthfully. "Frequently bought
-- together" is only claimed when there is real co-purchase data behind it.
-- ============================================================================

create or replace function public.frequently_bought_together(
  p_product_id uuid, p_limit integer default 3)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_items    jsonb;
  v_source   text := 'copurchase';
  v_category uuid;
  v_shop     uuid;
begin
  select category_id, shop_id into v_category, v_shop
    from public.products where id = p_product_id;

  -- 1. Real co-purchase pairs: products that appeared in the same basket.
  select coalesce(jsonb_agg(row_to_json(t) order by t.together desc), '[]'::jsonb)
    into v_items
    from (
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

  -- 2. Same category — a defensible pairing, labelled differently.
  if jsonb_array_length(v_items) = 0 and v_category is not null then
    v_source := 'category';
    select coalesce(jsonb_agg(row_to_json(t) order by t.together desc), '[]'::jsonb)
      into v_items
      from (
        select p.id, p.name, p.slug, p.price, p.compare_at_price, p.rating_average,
               p.rating_count, p.stock_quantity, p.has_variants,
               s.name as shop_name, s.slug as shop_slug,
               (select pi.image_url from public.product_images pi
                 where pi.product_id = p.id order by pi.is_primary desc, pi.sort_order limit 1) as image_url,
               p.sold_count as together
          from public.products p
          join public.shops s on s.id = p.shop_id and s.status = 'active'
         where p.status = 'active'
           and p.category_id = v_category
           and p.id <> p_product_id
         order by p.sold_count desc, p.rating_average desc
         limit greatest(p_limit, 1)
      ) t;
  end if;

  -- 3. Same shop — still relevant, and keeps the vendor's basket together.
  if jsonb_array_length(v_items) = 0 and v_shop is not null then
    v_source := 'shop';
    select coalesce(jsonb_agg(row_to_json(t) order by t.together desc), '[]'::jsonb)
      into v_items
      from (
        select p.id, p.name, p.slug, p.price, p.compare_at_price, p.rating_average,
               p.rating_count, p.stock_quantity, p.has_variants,
               s.name as shop_name, s.slug as shop_slug,
               (select pi.image_url from public.product_images pi
                 where pi.product_id = p.id order by pi.is_primary desc, pi.sort_order limit 1) as image_url,
               p.sold_count as together
          from public.products p
          join public.shops s on s.id = p.shop_id and s.status = 'active'
         where p.status = 'active' and p.shop_id = v_shop and p.id <> p_product_id
         order by p.sold_count desc, p.rating_average desc
         limit greatest(p_limit, 1)
      ) t;
  end if;

  return jsonb_build_object('source', v_source, 'items', v_items);
end; $$;

grant execute on function public.frequently_bought_together(uuid, integer) to anon, authenticated;
