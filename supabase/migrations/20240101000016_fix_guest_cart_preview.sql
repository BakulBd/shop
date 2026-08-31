-- ============================================================================
-- Bazario — 0016 · Fix guest_cart_preview
-- ============================================================================
-- The previous version referenced the `v_var` record inside jsonb_build_object
-- even on the no-variant path. plpgsql evaluates the whole expression, so an
-- unassigned record raised 55000 ("record is not assigned yet") for every cart
-- line without a variant — which is most of them.
--
-- Fixed by holding the variant name in its own scalar, assigned only on the
-- branch that reads a variant.
-- ============================================================================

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
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    return jsonb_build_object('lines', '[]'::jsonb, 'subtotal', 0, 'item_count', 0,
                              'delivery_fee', 0);
  end if;

  for v_item in select * from jsonb_array_elements(p_items) limit 100
  loop
    begin
      v_product := (v_item ->> 'product_id')::uuid;
      v_variant := nullif(v_item ->> 'variant_id', '')::uuid;
      v_qty     := greatest(least(coalesce((v_item ->> 'quantity')::int, 1), 999), 1);
    exception when others then
      continue;   -- malformed entry from a hand-edited localStorage value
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

    -- Silently drop anything no longer purchasable, as the signed-in cart does.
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

  return jsonb_build_object(
    'lines', v_lines,
    'subtotal', v_subtotal,
    'item_count', v_count,
    'delivery_fee', public.delivery_fee_for(
      v_subtotal,
      (select count(distinct l ->> 'shop_id')::int from jsonb_array_elements(v_lines) l))
  );
end; $$;

grant execute on function public.guest_cart_preview(jsonb) to anon, authenticated;
