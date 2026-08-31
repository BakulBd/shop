-- ============================================================================
-- Bazario — 0017 · Delivery-fee edge case and defensive cart parsing
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. An empty basket was quoted a delivery fee.
--    delivery_fee_for(0, 0) fell through to the flat fee, because a zero
--    subtotal is not >= the free-delivery threshold. The storefront happened to
--    guard this in TypeScript, but the function itself was wrong — and it is
--    also called by place_order() and guest_cart_preview().
-- ---------------------------------------------------------------------------
create or replace function public.delivery_fee_for(p_subtotal numeric, p_shop_count integer)
returns numeric language plpgsql stable security definer set search_path = '' as $$
declare v jsonb; v_flat numeric; v_free numeric; v_per_shop numeric;
begin
  -- Nothing in the basket, nothing to deliver.
  if coalesce(p_subtotal, 0) <= 0 or coalesce(p_shop_count, 0) <= 0 then
    return 0;
  end if;

  select value into v from public.settings where key = 'delivery';
  v_flat     := coalesce((v ->> 'flat_fee')::numeric, 0);
  v_free     := coalesce((v ->> 'free_over')::numeric, 0);
  v_per_shop := coalesce((v ->> 'per_shop_fee')::numeric, 0);

  if v_free > 0 and p_subtotal >= v_free then return 0; end if;
  return v_flat + (p_shop_count - 1) * v_per_shop;
end; $$;

grant execute on function public.delivery_fee_for(numeric, integer) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. A single malformed field discarded the whole cart line.
--    product_id and variant_id must parse — without them there is nothing to
--    look up. A bad quantity, though, is recoverable: fall back to 1 rather
--    than silently dropping something the shopper actually chose.
-- ---------------------------------------------------------------------------
create or replace function public.guest_cart_preview(p_items jsonb)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_item     jsonb;
  v_product  uuid;
  v_variant  uuid;
  v_qty      integer;
  v_row      record;
  v_var      record;
  v_var_name text;
  v_price    numeric;
  v_stock    integer;
  v_issue    text;
  v_lines    jsonb := '[]'::jsonb;
  v_subtotal numeric := 0;
  v_count    integer := 0;
  v_shops    integer := 0;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    return jsonb_build_object('lines', '[]'::jsonb, 'subtotal', 0, 'item_count', 0,
                              'delivery_fee', 0);
  end if;

  for v_item in select * from jsonb_array_elements(p_items) limit 100
  loop
    -- Identity must parse; without it there is nothing to price.
    begin
      v_product := (v_item ->> 'product_id')::uuid;
      v_variant := nullif(v_item ->> 'variant_id', '')::uuid;
    exception when others then
      continue;
    end;

    -- Quantity is recoverable.
    begin
      v_qty := greatest(least(coalesce((v_item ->> 'quantity')::int, 1), 999), 1);
    exception when others then
      v_qty := 1;
    end;

    select p.id, p.name, p.slug, p.price, p.compare_at_price, p.stock_quantity,
           p.track_inventory, p.allow_backorder, p.has_variants,
           s.id as shop_id, s.name as shop_name, s.slug as shop_slug,
           (select pi.image_url from public.product_images pi
             where pi.product_id = p.id order by pi.is_primary desc, pi.sort_order limit 1) as image_url
      into v_row
      from public.products p
      join public.shops s on s.id = p.shop_id
     where p.id = v_product and p.status = 'active' and s.status = 'active';

    if not found then continue; end if;

    v_price    := v_row.price;
    v_stock    := v_row.stock_quantity;
    v_issue    := null;
    v_var_name := null;

    if v_variant is not null then
      select pv.name, pv.price, pv.stock_quantity
        into v_var
        from public.product_variants pv
       where pv.id = v_variant and pv.product_id = v_product and pv.is_active;
      if not found then continue; end if;
      v_var_name := v_var.name;
      v_price    := v_var.price;
      v_stock    := v_var.stock_quantity;
    elsif v_row.has_variants then
      continue;   -- needs an option; the product page will ask for one
    end if;

    if v_row.track_inventory and not v_row.allow_backorder then
      if v_stock <= 0 then
        v_issue := 'Out of stock.';
      elsif v_stock < v_qty then
        v_issue := format('Only %s left — reduce the quantity to continue.', v_stock);
      end if;
    end if;

    v_lines := v_lines || jsonb_build_object(
      'id', v_product::text || coalesce('::' || v_variant::text, ''),
      'product_id', v_product,
      'variant_id', v_variant,
      'name', v_row.name,
      'slug', v_row.slug,
      'variant_name', v_var_name,
      'image_url', v_row.image_url,
      'shop_id', v_row.shop_id,
      'shop_name', v_row.shop_name,
      'shop_slug', v_row.shop_slug,
      'quantity', v_qty,
      'unit_price', v_price,
      'compare_at_price', v_row.compare_at_price,
      'line_total', round(v_price * v_qty, 2),
      'stock_quantity', v_stock,
      'track_inventory', v_row.track_inventory,
      'allow_backorder', v_row.allow_backorder,
      'issue', v_issue
    );

    v_subtotal := v_subtotal + round(v_price * v_qty, 2);
    v_count := v_count + v_qty;
  end loop;

  select count(distinct l ->> 'shop_id')::int into v_shops
    from jsonb_array_elements(v_lines) l;

  return jsonb_build_object(
    'lines', v_lines,
    'subtotal', v_subtotal,
    'item_count', v_count,
    'delivery_fee', public.delivery_fee_for(v_subtotal, v_shops)
  );
end; $$;

grant execute on function public.guest_cart_preview(jsonb) to anon, authenticated;
