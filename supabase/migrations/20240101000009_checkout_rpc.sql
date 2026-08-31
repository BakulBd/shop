-- ============================================================================
-- Bazario — 0009 · Server-authoritative commerce RPCs
-- ============================================================================
-- NOTHING financial is ever accepted from the client. The browser sends an
-- address id, a payment method and (optionally) a coupon code. Every price,
-- discount, fee and total below is read from the database inside a single
-- transaction, with the affected stock rows locked FOR UPDATE.
-- ============================================================================

create sequence if not exists public.order_number_seq start 100000;

create or replace function public.generate_order_number()
returns text language sql volatile set search_path = '' as $$
  select 'BZ-' || to_char(now(), 'YYMM') || '-' ||
         lpad(nextval('public.order_number_seq')::text, 6, '0');
$$;

-- ---------------------------------------------------------------------------
-- validate_coupon — the single source of truth for discounts.
-- Returns { valid, reason, coupon_id, code, discount, discount_type, value }
-- ---------------------------------------------------------------------------
create or replace function public.validate_coupon(
  p_code text,
  p_subtotal numeric,
  p_shop_ids uuid[] default null
) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  c public.coupons%rowtype;
  v_uid uuid := auth.uid();
  v_used_by_user integer;
  v_eligible_subtotal numeric := p_subtotal;
  v_discount numeric;
begin
  if v_uid is null then
    return jsonb_build_object('valid', false, 'reason', 'You need to sign in to use a coupon.');
  end if;
  if p_code is null or btrim(p_code) = '' then
    return jsonb_build_object('valid', false, 'reason', 'Enter a coupon code.');
  end if;

  select * into c from public.coupons where upper(code) = upper(btrim(p_code));

  if not found then
    return jsonb_build_object('valid', false, 'reason', 'That coupon code does not exist.');
  end if;
  if c.status <> 'active' then
    return jsonb_build_object('valid', false, 'reason', 'This coupon is no longer active.');
  end if;
  if c.starts_at > now() then
    return jsonb_build_object('valid', false, 'reason', 'This coupon is not active yet.');
  end if;
  if c.expires_at is not null and c.expires_at <= now() then
    return jsonb_build_object('valid', false, 'reason', 'This coupon has expired.');
  end if;
  if c.usage_limit is not null and c.used_count >= c.usage_limit then
    return jsonb_build_object('valid', false, 'reason', 'This coupon has reached its usage limit.');
  end if;

  select count(*) into v_used_by_user
    from public.coupon_redemptions r
   where r.coupon_id = c.id and r.user_id = v_uid;
  if v_used_by_user >= c.per_user_limit then
    return jsonb_build_object('valid', false, 'reason', 'You have already used this coupon.');
  end if;

  -- Shop-scoped coupons only discount that shop's portion of the basket.
  if c.shop_id is not null then
    if p_shop_ids is null or not (c.shop_id = any (p_shop_ids)) then
      return jsonb_build_object('valid', false,
        'reason', 'This coupon only applies to items from a specific shop.');
    end if;
    select coalesce(sum(ci.quantity * coalesce(v.price, pr.price)), 0)
      into v_eligible_subtotal
      from public.cart_items ci
      join public.carts ct on ct.id = ci.cart_id and ct.user_id = v_uid
      join public.products pr on pr.id = ci.product_id
      left join public.product_variants v on v.id = ci.variant_id
     where not ci.saved_for_later and pr.shop_id = c.shop_id;
  end if;

  if v_eligible_subtotal < c.minimum_order_amount then
    return jsonb_build_object('valid', false,
      'reason', format('Spend at least %s to use this coupon.', c.minimum_order_amount));
  end if;

  if c.discount_type = 'percentage' then
    v_discount := round(v_eligible_subtotal * c.discount_value / 100.0, 2);
  else
    v_discount := c.discount_value;
  end if;

  if c.maximum_discount is not null then
    v_discount := least(v_discount, c.maximum_discount);
  end if;
  -- A coupon can never make an order negative.
  v_discount := greatest(least(v_discount, v_eligible_subtotal), 0);

  return jsonb_build_object(
    'valid', true,
    'coupon_id', c.id,
    'code', c.code,
    'discount', v_discount,
    'discount_type', c.discount_type,
    'discount_value', c.discount_value,
    'shop_id', c.shop_id,
    'description', c.description);
end;
$$;

grant execute on function public.validate_coupon(text, numeric, uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- delivery_fee_for — derived from the `delivery` settings row, never from the
-- client.
-- ---------------------------------------------------------------------------
create or replace function public.delivery_fee_for(p_subtotal numeric, p_shop_count integer)
returns numeric language plpgsql stable security definer set search_path = '' as $$
declare v jsonb; v_flat numeric; v_free numeric; v_per_shop numeric;
begin
  select value into v from public.settings where key = 'delivery';
  v_flat     := coalesce((v ->> 'flat_fee')::numeric, 0);
  v_free     := coalesce((v ->> 'free_over')::numeric, 0);
  v_per_shop := coalesce((v ->> 'per_shop_fee')::numeric, 0);
  if v_free > 0 and p_subtotal >= v_free then return 0; end if;
  return v_flat + (greatest(p_shop_count, 1) - 1) * v_per_shop;
end; $$;

grant execute on function public.delivery_fee_for(numeric, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- place_order — the checkout transaction.
-- ---------------------------------------------------------------------------
create or replace function public.place_order(
  p_address_id uuid,
  p_payment_method text default 'cod',
  p_coupon_code text default null,
  p_notes text default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid        uuid := auth.uid();
  v_cart_id    uuid;
  v_addr       public.addresses%rowtype;
  v_item       record;
  v_order_id   uuid;
  v_order_no   text;
  v_subtotal   numeric := 0;
  v_discount   numeric := 0;
  v_delivery   numeric := 0;
  v_tax        numeric := 0;
  v_total      numeric := 0;
  v_shop_ids   uuid[] := '{}';
  v_coupon     jsonb;
  v_coupon_id  uuid;
  v_max_items  integer;
  v_min_order  numeric;
  v_tax_cfg    jsonb;
  v_item_count integer := 0;
  v_unit_price numeric;
  v_available  integer;
  v_shop_row   record;
  v_os_id      uuid;
  v_updated    integer;
  v_shop_share numeric;
  v_ship_snapshot jsonb;
begin
  if v_uid is null then
    raise exception 'You must be signed in to place an order.' using errcode = '28000';
  end if;
  if not public.is_account_active() then
    raise exception 'Your account is not active.' using errcode = '42501';
  end if;

  -- Serialise concurrent checkouts by the same user (double-submit guard).
  perform pg_advisory_xact_lock(hashtext('bazario:checkout:' || v_uid::text));

  select id into v_cart_id from public.carts where user_id = v_uid for update;
  if v_cart_id is null then
    raise exception 'Your cart is empty.' using errcode = 'P0002';
  end if;

  select * into v_addr from public.addresses where id = p_address_id and user_id = v_uid;
  if not found then
    raise exception 'Delivery address not found.' using errcode = 'P0002';
  end if;

  if p_payment_method not in ('cod') then
    raise exception 'Unsupported payment method: %', p_payment_method using errcode = '22023';
  end if;

  select coalesce((value ->> 'max_items_per_order')::int, 50),
         coalesce((value ->> 'min_order_amount')::numeric, 0)
    into v_max_items, v_min_order
    from public.settings where key = 'orders';
  select value into v_tax_cfg from public.settings where key = 'tax';

  -- --- Validate every line and lock the stock rows -------------------------
  create temporary table _checkout_lines (
    product_id uuid, variant_id uuid, shop_id uuid, shop_name text,
    product_name text, variant_name text, sku text, image_url text,
    quantity int, unit_price numeric, line_total numeric
  ) on commit drop;

  for v_item in
    select ci.product_id, ci.variant_id, ci.quantity
      from public.cart_items ci
     where ci.cart_id = v_cart_id and not ci.saved_for_later
     -- Deterministic lock order: two concurrent checkouts touching the same
     -- products acquire their row locks in the same sequence, so they queue
     -- instead of deadlocking.
     order by ci.product_id, ci.variant_id nulls first
  loop
    -- Lock the product row; this is what makes the "last item" race safe.
    select p.id, p.shop_id, p.name, p.sku, p.price, p.status,
           p.stock_quantity, p.track_inventory, p.allow_backorder, p.has_variants,
           s.name as shop_name, s.status as shop_status
      into v_shop_row
      from public.products p
      join public.shops s on s.id = p.shop_id
     where p.id = v_item.product_id
     for no key update of p;

    if not found then
      raise exception 'A product in your cart is no longer available.' using errcode = 'P0002';
    end if;
    if v_shop_row.status <> 'active' then
      raise exception 'Product "%" is no longer available for purchase.', v_shop_row.name
        using errcode = 'P0002';
    end if;
    if v_shop_row.shop_status <> 'active' then
      raise exception 'The shop selling "%" is not accepting orders right now.', v_shop_row.name
        using errcode = 'P0002';
    end if;

    if v_item.variant_id is not null then
      declare
        v_v record;
      begin
        select pv.* into v_v from public.product_variants pv
         where pv.id = v_item.variant_id and pv.product_id = v_item.product_id
         for no key update;
        if not found or not v_v.is_active then
          raise exception 'The selected option for "%" is unavailable.', v_shop_row.name
            using errcode = 'P0002';
        end if;
        v_unit_price := v_v.price;
        v_available  := v_v.stock_quantity;
        insert into _checkout_lines values (
          v_shop_row.id, v_v.id, v_shop_row.shop_id, v_shop_row.shop_name,
          v_shop_row.name, v_v.name, coalesce(v_v.sku, v_shop_row.sku), v_v.image_url,
          v_item.quantity, v_unit_price, round(v_unit_price * v_item.quantity, 2));
      end;
    else
      v_unit_price := v_shop_row.price;
      v_available  := v_shop_row.stock_quantity;
      insert into _checkout_lines values (
        v_shop_row.id, null, v_shop_row.shop_id, v_shop_row.shop_name,
        v_shop_row.name, null, v_shop_row.sku,
        (select pi.image_url from public.product_images pi
          where pi.product_id = v_shop_row.id order by pi.is_primary desc, pi.sort_order limit 1),
        v_item.quantity, v_unit_price, round(v_unit_price * v_item.quantity, 2));
    end if;

    if v_shop_row.track_inventory and not v_shop_row.allow_backorder
       and v_available < v_item.quantity then
      raise exception 'Only % left of "%".', v_available, v_shop_row.name using errcode = 'P0002';
    end if;

    v_subtotal := v_subtotal + round(v_unit_price * v_item.quantity, 2);
    v_item_count := v_item_count + v_item.quantity;
    if not (v_shop_row.shop_id = any (v_shop_ids)) then
      v_shop_ids := array_append(v_shop_ids, v_shop_row.shop_id);
    end if;
  end loop;

  if v_item_count = 0 then
    raise exception 'Your cart is empty.' using errcode = 'P0002';
  end if;
  if v_item_count > v_max_items then
    raise exception 'Orders are limited to % items.', v_max_items using errcode = '22023';
  end if;
  if v_subtotal < v_min_order then
    raise exception 'Minimum order amount is %.', v_min_order using errcode = '22023';
  end if;

  -- --- Coupon (server-side, again) -----------------------------------------
  if p_coupon_code is not null and btrim(p_coupon_code) <> '' then
    v_coupon := public.validate_coupon(p_coupon_code, v_subtotal, v_shop_ids);
    if not (v_coupon ->> 'valid')::boolean then
      raise exception '%', coalesce(v_coupon ->> 'reason', 'This coupon cannot be used.')
        using errcode = '22023';
    end if;
    v_discount  := (v_coupon ->> 'discount')::numeric;
    v_coupon_id := (v_coupon ->> 'coupon_id')::uuid;
  end if;

  v_delivery := public.delivery_fee_for(v_subtotal, array_length(v_shop_ids, 1));

  if coalesce((v_tax_cfg ->> 'enabled')::boolean, false) then
    v_tax := round((v_subtotal - v_discount) * coalesce((v_tax_cfg ->> 'rate')::numeric, 0) / 100.0, 2);
  end if;

  v_total := greatest(v_subtotal - v_discount + v_delivery + v_tax, 0);

  -- --- Persist --------------------------------------------------------------
  v_order_no := public.generate_order_number();
  v_ship_snapshot := jsonb_build_object(
    'full_name', v_addr.full_name, 'phone', v_addr.phone,
    'address_line', v_addr.address_line, 'address_line_2', v_addr.address_line_2,
    'area', v_addr.area, 'city', v_addr.city, 'state', v_addr.state,
    'postal_code', v_addr.postal_code, 'country', v_addr.country, 'label', v_addr.label);

  insert into public.orders (
    user_id, order_number, subtotal, discount, delivery_fee, tax, total,
    coupon_id, coupon_code, payment_method, payment_status, order_status,
    shipping_address_snapshot, contact_phone, contact_email, notes)
  values (
    v_uid, v_order_no, v_subtotal, v_discount, v_delivery, v_tax, v_total,
    v_coupon_id, nullif(btrim(coalesce(p_coupon_code, '')), ''),
    p_payment_method, 'pending', 'pending',
    v_ship_snapshot, v_addr.phone,
    (select email from public.profiles where id = v_uid),
    nullif(btrim(coalesce(p_notes, '')), ''))
  returning id into v_order_id;

  -- One sub-order per shop; the discount is split pro-rata across shops.
  for v_shop_row in
    select shop_id, sum(line_total) as shop_subtotal from _checkout_lines group by shop_id
  loop
    v_shop_share := case when v_subtotal > 0
      then round(v_discount * (v_shop_row.shop_subtotal / v_subtotal), 2) else 0 end;

    insert into public.order_shops (order_id, shop_id, subtotal, discount, delivery_fee, total, status)
    values (v_order_id, v_shop_row.shop_id, v_shop_row.shop_subtotal, v_shop_share, 0,
            greatest(v_shop_row.shop_subtotal - v_shop_share, 0), 'pending')
    returning id into v_os_id;

    insert into public.order_items (
      order_id, order_shop_id, shop_id, product_id, variant_id,
      product_name_snapshot, variant_name_snapshot, sku_snapshot,
      image_url_snapshot, shop_name_snapshot, quantity, unit_price, subtotal)
    select v_order_id, v_os_id, l.shop_id, l.product_id, l.variant_id,
           l.product_name, l.variant_name, l.sku, l.image_url, l.shop_name,
           l.quantity, l.unit_price, l.line_total
      from _checkout_lines l where l.shop_id = v_shop_row.shop_id;

    update public.shops set total_sales = total_sales + v_shop_row.shop_subtotal
      where id = v_shop_row.shop_id;

    perform public.notify_user(
      (select owner_id from public.shops where id = v_shop_row.shop_id),
      'New order received',
      format('Order %s contains %s item(s) from your shop.', v_order_no,
             (select sum(quantity) from _checkout_lines where shop_id = v_shop_row.shop_id)),
      'order', '/vendor/orders/' || v_os_id::text,
      jsonb_build_object('order_id', v_order_id, 'order_shop_id', v_os_id));
  end loop;

  -- --- Decrement stock atomically ------------------------------------------
  for v_item in select * from _checkout_lines loop
    -- The rows were locked FOR NO KEY UPDATE in the validation loop above and
    -- stay locked until this transaction commits, so no other checkout can
    -- slip between the check and this decrement. greatest(...,0) keeps stock
    -- non-negative for backorder-enabled products.
    if v_item.variant_id is not null then
      update public.product_variants
         set stock_quantity = greatest(stock_quantity - v_item.quantity, 0)
       where id = v_item.variant_id;
    else
      update public.products
         set stock_quantity = greatest(stock_quantity - v_item.quantity, 0)
       where id = v_item.product_id
         and (not track_inventory or allow_backorder or stock_quantity >= v_item.quantity);
      get diagnostics v_updated = row_count;
      if v_updated = 0 then
        raise exception 'Someone just bought the last "%". Please adjust your cart.',
          v_item.product_name using errcode = 'P0002';
      end if;
    end if;

    update public.products set sold_count = sold_count + v_item.quantity
      where id = v_item.product_id;

    insert into public.inventory_movements (
      product_id, variant_id, shop_id, change, stock_after, reason, reference_id, created_by)
    values (
      v_item.product_id, v_item.variant_id, v_item.shop_id, -v_item.quantity,
      coalesce(
        (select stock_quantity from public.product_variants where id = v_item.variant_id),
        (select stock_quantity from public.products where id = v_item.product_id)),
      'order_placed', v_order_id, v_uid);
  end loop;

  -- --- Payment intent, timeline, coupon usage, cart cleanup ----------------
  insert into public.payments (order_id, provider, amount, status, metadata)
  values (v_order_id, p_payment_method, v_total, 'pending',
          jsonb_build_object('method', p_payment_method));

  insert into public.order_events (order_id, status, message, actor_id)
  values (v_order_id, 'pending', 'Order placed', v_uid);

  if v_coupon_id is not null then
    update public.coupons set used_count = used_count + 1 where id = v_coupon_id;
    insert into public.coupon_redemptions (coupon_id, user_id, order_id, amount)
    values (v_coupon_id, v_uid, v_order_id, v_discount);
  end if;

  delete from public.cart_items where cart_id = v_cart_id and not saved_for_later;

  perform public.notify_user(v_uid, 'Order placed',
    format('Your order %s has been placed successfully.', v_order_no),
    'order', '/account/orders/' || v_order_id::text,
    jsonb_build_object('order_id', v_order_id));

  perform public.log_audit('order.created', 'order', v_order_id::text, null,
    jsonb_build_object('order_number', v_order_no, 'total', v_total));

  return jsonb_build_object(
    'order_id', v_order_id, 'order_number', v_order_no,
    'subtotal', v_subtotal, 'discount', v_discount, 'delivery_fee', v_delivery,
    'tax', v_tax, 'total', v_total);
end;
$$;

grant execute on function public.place_order(uuid, text, text, text) to authenticated;
