-- ============================================================================
-- Bazario — 0037 · Guest checkout
-- ============================================================================
-- Until now a shopper had to create an account before they could pay. Every
-- study of checkout abandonment puts forced registration at or near the top,
-- and it is a strange thing to insist on: the marketplace already collects a
-- name, an address, a phone number and an email during checkout — an account is
-- a *convenience* being demanded as a *toll*.
--
-- The design problem is that everything about order access here is built on
-- `auth.uid()`. A guest has none. Three ways to solve that, and the reasons for
-- the one chosen:
--
--   Create a shadow account silently — rejected. It fills `profiles` with rows
--   nobody asked for, and quietly making an account for somebody who declined
--   one is exactly the pattern this project avoids elsewhere.
--
--   Let anyone read an order by its number — rejected. Order numbers are
--   sequential-ish and guessable, and "enter your order number" with no second
--   factor is an enumeration oracle.
--
--   **An unguessable token, issued once.** `orders.user_id` becomes nullable
--   and a guest order carries a random `guest_token`. Access is only ever
--   through a function that takes that token; there is no policy that lets an
--   anonymous session select an order row directly. The token goes in the
--   confirmation page URL and the receipt email, which is the same mechanism a
--   password reset uses and is safe for the same reason.
--
-- A guest who later registers with the same address claims their history, so
-- nothing is stranded.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Orders may now belong to nobody.
-- ---------------------------------------------------------------------------
alter table public.orders
  alter column user_id drop not null,
  add column if not exists guest_token uuid,
  add column if not exists guest_name text,
  -- Set when a registered account later claims this order, so the claim is
  -- auditable rather than a silent rewrite of user_id.
  add column if not exists claimed_at timestamptz;

-- Random, unguessable, and unique. This is the only key to a guest order.
create unique index if not exists orders_guest_token_key
  on public.orders (guest_token) where guest_token is not null;
create index if not exists orders_guest_email_idx
  on public.orders (lower(contact_email)) where user_id is null;

-- An order belongs to somebody or to a token, never to neither.
alter table public.orders drop constraint if exists orders_owner_present;
alter table public.orders add constraint orders_owner_present
  check (user_id is not null or guest_token is not null);

-- `owns_order` is used by several policies and would now return false for a
-- guest order, which is correct — a guest reads through the token function
-- instead, never through a policy.

-- ---------------------------------------------------------------------------
-- place_guest_order — checkout without an account.
--
-- Takes the same client-side cart shape `guest_cart_preview()` already prices,
-- so the browser sends *references* and the server decides every figure. A
-- forged unit price in the payload is ignored exactly as it is for a signed-in
-- shopper, because no price is read from the payload at all.
-- ---------------------------------------------------------------------------
create or replace function public.place_guest_order(
  p_items jsonb,
  p_email text,
  p_full_name text,
  p_phone text,
  p_address jsonb,
  p_payment_method text default 'cod',
  p_coupon_code text default null,
  p_notes text default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_cfg jsonb; v_item jsonb; v_product record; v_variant record;
  v_order_id uuid; v_order_no text; v_token uuid := gen_random_uuid();
  v_qty int; v_unit numeric; v_available int;
  v_subtotal numeric := 0; v_discount numeric := 0; v_delivery numeric := 0;
  v_tax numeric := 0; v_total numeric := 0;
  v_shop_ids uuid[] := '{}'; v_coupon jsonb; v_coupon_id uuid;
  v_tax_cfg jsonb; v_shop_row record; v_os_id uuid; v_share numeric;
  v_count int := 0; v_existing uuid;
begin
  select value into v_cfg from public.settings where key = 'orders';
  if not coalesce((v_cfg ->> 'guest_checkout')::boolean, true) then
    raise exception 'This marketplace requires an account to order.' using errcode = 'P0001';
  end if;

  if p_email is null or p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Enter a valid email address so we can send your receipt.'
      using errcode = '22023';
  end if;
  if coalesce(btrim(p_full_name), '') = '' then
    raise exception 'Enter the name for the delivery.' using errcode = '22023';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Your basket is empty.' using errcode = '22023';
  end if;

  -- An address that already belongs to an account means somebody is checking
  -- out as a guest with an email they own. That is allowed — but the order is
  -- attached to the account rather than left as an orphan, so it appears in
  -- their history immediately.
  select id into v_existing from public.profiles where lower(email) = lower(btrim(p_email));

  create temporary table if not exists _guest_lines (
    product_id uuid, variant_id uuid, shop_id uuid, shop_name text,
    name text, variant_name text, sku text, image_url text,
    quantity int, unit_price numeric, line_total numeric
  ) on commit drop;
  delete from _guest_lines;

  -- Capped with a LIMIT: jsonb has no slice syntax, and an unbounded basket
  -- from an anonymous caller is a denial-of-service with a JSON array.
  for v_item in select value from jsonb_array_elements(p_items) limit 50
  loop
    select p.*, s.name as shop_name into v_product
      from public.products p
      join public.shops s on s.id = p.shop_id and s.status = 'active'
     where p.id = (v_item ->> 'product_id')::uuid and p.status = 'active'
     for no key update of p;

    continue when not found;

    v_qty := greatest(least(coalesce((v_item ->> 'quantity')::int, 1), 999), 1);

    if v_item ? 'variant_id' and (v_item ->> 'variant_id') is not null then
      select * into v_variant from public.product_variants
       where id = (v_item ->> 'variant_id')::uuid and product_id = v_product.id and is_active
       for no key update;
      continue when not found;

      v_unit := v_variant.price;
      v_available := v_variant.stock_quantity;
      insert into _guest_lines values (
        v_product.id, v_variant.id, v_product.shop_id, v_product.shop_name,
        v_product.name, v_variant.name, coalesce(v_variant.sku, v_product.sku),
        v_variant.image_url, v_qty, v_unit, round(v_unit * v_qty, 2));
    else
      if v_product.has_variants then
        raise exception '"%" needs an option chosen.', v_product.name using errcode = '22023';
      end if;
      -- The same live price a signed-in shopper pays, flash sale included.
      v_unit := coalesce((public.effective_price(v_product.id) ->> 'price')::numeric, v_product.price);
      v_available := v_product.stock_quantity;
      insert into _guest_lines values (
        v_product.id, null, v_product.shop_id, v_product.shop_name,
        v_product.name, null, v_product.sku,
        (select pi.image_url from public.product_images pi
          where pi.product_id = v_product.id order by pi.is_primary desc, pi.sort_order limit 1),
        v_qty, v_unit, round(v_unit * v_qty, 2));
    end if;

    if v_product.track_inventory and not v_product.allow_backorder and v_available < v_qty then
      raise exception 'Only % left of "%".', v_available, v_product.name using errcode = 'P0002';
    end if;

    v_subtotal := v_subtotal + round(v_unit * v_qty, 2);
    v_count := v_count + v_qty;
    if not (v_product.shop_id = any (v_shop_ids)) then
      v_shop_ids := array_append(v_shop_ids, v_product.shop_id);
    end if;
  end loop;

  if v_count = 0 then
    raise exception 'Nothing in your basket is still available.' using errcode = 'P0002';
  end if;

  if p_coupon_code is not null and btrim(p_coupon_code) <> '' then
    v_coupon := public.validate_coupon(p_coupon_code, v_subtotal, v_shop_ids);
    if not (v_coupon ->> 'valid')::boolean then
      raise exception '%', coalesce(v_coupon ->> 'reason', 'This coupon cannot be used.')
        using errcode = '22023';
    end if;
    v_discount := (v_coupon ->> 'discount')::numeric;
    v_coupon_id := (v_coupon ->> 'coupon_id')::uuid;
  end if;

  v_delivery := public.delivery_fee_for(v_subtotal, array_length(v_shop_ids, 1));

  select value into v_tax_cfg from public.settings where key = 'tax';
  if coalesce((v_tax_cfg ->> 'enabled')::boolean, false) then
    v_tax := round((v_subtotal - v_discount) * coalesce((v_tax_cfg ->> 'rate')::numeric, 0) / 100.0, 2);
  end if;

  v_total := greatest(v_subtotal - v_discount + v_delivery + v_tax, 0);
  v_order_no := public.generate_order_number();

  insert into public.orders (
    user_id, guest_token, guest_name, order_number, subtotal, discount, delivery_fee, tax, total,
    coupon_id, coupon_code, payment_method, payment_status, order_status,
    shipping_address_snapshot, contact_phone, contact_email, notes)
  values (
    v_existing, case when v_existing is null then v_token else null end,
    btrim(p_full_name), v_order_no,
    v_subtotal, v_discount, v_delivery, v_tax, v_total,
    v_coupon_id, nullif(btrim(coalesce(p_coupon_code, '')), ''),
    p_payment_method, 'pending', 'pending',
    p_address || jsonb_build_object('full_name', btrim(p_full_name), 'phone', p_phone),
    p_phone, lower(btrim(p_email)), nullif(btrim(coalesce(p_notes, '')), ''))
  returning id into v_order_id;

  for v_shop_row in
    select shop_id, sum(line_total) as shop_subtotal from _guest_lines group by shop_id
  loop
    v_share := case when v_subtotal > 0
      then round(v_discount * (v_shop_row.shop_subtotal / v_subtotal), 2) else 0 end;

    insert into public.order_shops (order_id, shop_id, subtotal, discount, delivery_fee, total, status)
    values (v_order_id, v_shop_row.shop_id, v_shop_row.shop_subtotal, v_share, 0,
            greatest(v_shop_row.shop_subtotal - v_share, 0), 'pending')
    returning id into v_os_id;

    insert into public.order_items (
      order_id, order_shop_id, shop_id, product_id, variant_id, product_name_snapshot,
      variant_name_snapshot, sku_snapshot, image_url_snapshot, shop_name_snapshot,
      quantity, unit_price, subtotal)
    select v_order_id, v_os_id, l.shop_id, l.product_id, l.variant_id, l.name,
           l.variant_name, l.sku, l.image_url, l.shop_name, l.quantity, l.unit_price, l.line_total
      from _guest_lines l where l.shop_id = v_shop_row.shop_id;

    perform public.notify_user(
      (select owner_id from public.shops where id = v_shop_row.shop_id),
      'New order',
      format('Order %s contains items from your shop.', v_order_no),
      'order', '/vendor/orders', jsonb_build_object('order_id', v_order_id));
  end loop;

  -- Stock comes down now, exactly as it does for a signed-in shopper.
  for v_shop_row in select * from _guest_lines loop
    update public.products
       set stock_quantity = case when track_inventory then greatest(stock_quantity - v_shop_row.quantity, 0)
                                 else stock_quantity end,
           sold_count = sold_count + v_shop_row.quantity
     where id = v_shop_row.product_id;

    if v_shop_row.variant_id is not null then
      update public.product_variants
         set stock_quantity = greatest(stock_quantity - v_shop_row.quantity, 0)
       where id = v_shop_row.variant_id;
    end if;

    insert into public.inventory_movements (
      product_id, variant_id, shop_id, change, stock_after, reason, reference_id)
    select v_shop_row.product_id, v_shop_row.variant_id, v_shop_row.shop_id,
           -v_shop_row.quantity, p.stock_quantity, 'order_placed', v_order_id
      from public.products p where p.id = v_shop_row.product_id;
  end loop;

  if v_coupon_id is not null then
    update public.coupons set used_count = used_count + 1 where id = v_coupon_id;
  end if;

  insert into public.payments (order_id, provider, amount, status, metadata)
  values (v_order_id, p_payment_method, v_total, 'pending',
          jsonb_build_object('method', p_payment_method, 'guest', v_existing is null));

  insert into public.order_events (order_id, status, message)
  values (v_order_id, 'pending', 'Order placed');

  -- The receipt is the only copy of the tracking link a guest gets, so it is
  -- queued directly rather than through notify_user, which needs an account.
  if v_existing is null then
    insert into public.email_outbox (to_email, to_name, template, subject, payload)
    values (lower(btrim(p_email)), btrim(p_full_name), 'order.update',
            format('Order %s confirmed', v_order_no),
            jsonb_build_object(
              'title', 'Thanks for your order',
              'message', format('Order %s is confirmed. Keep this email — the link below is how you track it.', v_order_no),
              'order_number', v_order_no,
              'link', '/orders/track?token=' || v_token::text));
  else
    perform public.notify_user(v_existing, 'Order placed',
      format('Order %s is confirmed.', v_order_no),
      'order', '/account/orders/' || v_order_id::text,
      jsonb_build_object('order_id', v_order_id));
  end if;

  return jsonb_build_object(
    'ok', true, 'order_id', v_order_id, 'order_number', v_order_no,
    -- Null when the email matched an existing account: that order is in their
    -- history and needs no token.
    'guest_token', case when v_existing is null then v_token else null end,
    'linked_to_account', v_existing is not null,
    'subtotal', v_subtotal, 'discount', v_discount, 'delivery_fee', v_delivery,
    'tax', v_tax, 'total', v_total);
end; $$;

grant execute on function public.place_guest_order(
  jsonb, text, text, text, jsonb, text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- track_guest_order — the only way to read a guest order.
--
-- Takes the token and nothing else. There is no policy allowing an anonymous
-- session to select from `orders`, so an order number alone is worthless and
-- there is nothing to enumerate.
-- ---------------------------------------------------------------------------
create or replace function public.track_guest_order(p_token uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare o record;
begin
  select * into o from public.orders where guest_token = p_token;
  if not found then
    return jsonb_build_object('found', false);
  end if;

  return jsonb_build_object(
    'found', true,
    'order_number', o.order_number,
    'placed_at', o.created_at,
    'status', o.order_status,
    'payment_status', o.payment_status,
    'payment_method', o.payment_method,
    'total', o.total,
    'subtotal', o.subtotal,
    'discount', o.discount,
    'delivery_fee', o.delivery_fee,
    'tax', o.tax,
    'currency', o.currency,
    'contact_email', o.contact_email,
    'address', o.shipping_address_snapshot,
    'shops', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', os.id, 'name', s.name, 'status', os.status,
        'tracking_number', os.tracking_number, 'courier', os.courier,
        'total', os.total,
        'items', (select jsonb_agg(jsonb_build_object(
                    'name', oi.product_name_snapshot,
                    'variant', oi.variant_name_snapshot,
                    'image_url', oi.image_url_snapshot,
                    'quantity', oi.quantity, 'unit_price', oi.unit_price,
                    'subtotal', oi.subtotal))
                    from public.order_items oi where oi.order_shop_id = os.id)))
        from public.order_shops os
        join public.shops s on s.id = os.shop_id
       where os.order_id = o.id), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('status', e.status, 'message', e.message,
                                          'at', e.created_at) order by e.created_at)
        from public.order_events e where e.order_id = o.id), '[]'::jsonb));
end; $$;

grant execute on function public.track_guest_order(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- claim_guest_orders — nothing is stranded by registering later.
--
-- Called after sign-in. Matches on the *verified* address of the account, so
-- claiming somebody else's orders would mean controlling their mailbox.
-- ---------------------------------------------------------------------------
create or replace function public.claim_guest_orders()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_email text; v_count int;
begin
  if v_uid is null then
    raise exception 'Please sign in.' using errcode = '28000';
  end if;

  select lower(email) into v_email from public.profiles where id = v_uid;
  if v_email is null then return jsonb_build_object('claimed', 0); end if;

  update public.orders
     set user_id = v_uid, guest_token = null, claimed_at = now()
   where user_id is null
     and lower(contact_email) = v_email;
  get diagnostics v_count = row_count;

  return jsonb_build_object('claimed', v_count);
end; $$;

grant execute on function public.claim_guest_orders() to authenticated;

-- Guest checkout is on by default; a marketplace that wants accounts can say so.
update public.settings
   set value = value || jsonb_build_object('guest_checkout', true)
 where key = 'orders' and not (value ? 'guest_checkout');
