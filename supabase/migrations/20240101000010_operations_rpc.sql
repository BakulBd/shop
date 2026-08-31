-- ============================================================================
-- Bazario — 0010 · Order lifecycle, cart, moderation and admin RPCs
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Order state machine
-- ---------------------------------------------------------------------------
create or replace function public.order_status_rank(s public.order_status)
returns int language sql immutable as $$
  select case s
    when 'pending' then 0 when 'confirmed' then 1 when 'processing' then 2
    when 'packed' then 3 when 'shipped' then 4 when 'delivered' then 5
    when 'returned' then 6 when 'refunded' then 7 when 'cancelled' then 8 end;
$$;

create or replace function public.is_valid_order_transition(
  p_from public.order_status, p_to public.order_status)
returns boolean language sql immutable as $$
  select case p_from
    when 'pending'    then p_to in ('confirmed','processing','cancelled')
    when 'confirmed'  then p_to in ('processing','packed','cancelled')
    when 'processing' then p_to in ('packed','shipped','cancelled')
    when 'packed'     then p_to in ('shipped','cancelled')
    when 'shipped'    then p_to in ('delivered','returned')
    when 'delivered'  then p_to in ('returned','refunded')
    when 'returned'   then p_to in ('refunded')
    else false
  end;
$$;

-- Restores stock for every line of a sub-order. Used by cancel / return flows.
create or replace function public.restore_order_shop_stock(
  p_order_shop_id uuid, p_reason public.inventory_reason)
returns void language plpgsql security definer set search_path = '' as $$
declare it record;
begin
  for it in
    select oi.product_id, oi.variant_id, oi.shop_id, oi.quantity
      from public.order_items oi where oi.order_shop_id = p_order_shop_id
  loop
    if it.product_id is null then continue; end if;
    if it.variant_id is not null then
      update public.product_variants set stock_quantity = stock_quantity + it.quantity
        where id = it.variant_id;
    end if;
    update public.products
       set stock_quantity = stock_quantity + it.quantity,
           sold_count     = greatest(sold_count - it.quantity, 0)
     where id = it.product_id;

    insert into public.inventory_movements (
      product_id, variant_id, shop_id, change, stock_after, reason, reference_id, created_by)
    values (it.product_id, it.variant_id, it.shop_id, it.quantity,
      coalesce((select stock_quantity from public.product_variants where id = it.variant_id),
               (select stock_quantity from public.products where id = it.product_id)),
      p_reason, p_order_shop_id, auth.uid());
  end loop;
end; $$;

-- Rolls the per-shop statuses up into the single status the customer sees.
create or replace function public.recompute_order_status(p_order_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_total int; v_cancelled int; v_finished int; v_min public.order_status; v_new public.order_status;
begin
  select count(*),
         count(*) filter (where status = 'cancelled'),
         count(*) filter (where status in ('delivered','cancelled','returned','refunded'))
    into v_total, v_cancelled, v_finished
    from public.order_shops where order_id = p_order_id;

  if v_total = 0 then return; end if;

  if v_cancelled = v_total then
    v_new := 'cancelled';
  elsif v_finished = v_total then
    v_new := 'delivered';
  else
    select status into v_min from public.order_shops
     where order_id = p_order_id and status not in ('cancelled','returned','refunded')
     order by public.order_status_rank(status) limit 1;
    v_new := coalesce(v_min, 'processing');
  end if;

  update public.orders
     set order_status = v_new,
         delivered_at = case when v_new = 'delivered' then coalesce(delivered_at, now()) else delivered_at end,
         cancelled_at = case when v_new = 'cancelled' then coalesce(cancelled_at, now()) else cancelled_at end
   where id = p_order_id and order_status is distinct from v_new;
end; $$;

-- ---------------------------------------------------------------------------
-- update_fulfillment_status — vendors move their own sub-order forward.
-- ---------------------------------------------------------------------------
create or replace function public.update_fulfillment_status(
  p_order_shop_id uuid,
  p_status public.order_status,
  p_note text default null,
  p_tracking_number text default null,
  p_courier text default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  os public.order_shops%rowtype;
  v_order public.orders%rowtype;
  v_is_admin boolean := public.has_permission('orders.write');
begin
  select * into os from public.order_shops where id = p_order_shop_id for update;
  if not found then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;
  if not (v_is_admin or public.owns_shop(os.shop_id)) then
    raise exception 'You do not have access to this order.' using errcode = '42501';
  end if;
  if not public.is_valid_order_transition(os.status, p_status) then
    raise exception 'Cannot change status from % to %.', os.status, p_status
      using errcode = '22023';
  end if;

  select * into v_order from public.orders where id = os.order_id;

  if p_status in ('cancelled','returned') then
    perform public.restore_order_shop_stock(
      os.id, case when p_status = 'cancelled' then 'order_cancelled' else 'order_returned' end);
    update public.shops set total_sales = greatest(total_sales - os.subtotal, 0)
      where id = os.shop_id;
  end if;

  update public.order_shops
     set status = p_status,
         tracking_number = coalesce(p_tracking_number, tracking_number),
         courier = coalesce(p_courier, courier),
         vendor_note = coalesce(p_note, vendor_note)
   where id = os.id;

  insert into public.order_events (order_id, order_shop_id, status, message, actor_id)
  values (os.order_id, os.id, p_status,
          coalesce(p_note, format('%s marked as %s',
            (select name from public.shops where id = os.shop_id), p_status)),
          auth.uid());

  perform public.recompute_order_status(os.order_id);

  -- Cash on delivery settles when every sub-order is delivered.
  if p_status = 'delivered' and v_order.payment_method = 'cod' then
    if not exists (select 1 from public.order_shops
                    where order_id = os.order_id and status <> 'delivered'
                      and status not in ('cancelled')) then
      update public.orders set payment_status = 'paid' where id = os.order_id;
      update public.payments set status = 'paid', paid_at = now()
        where order_id = os.order_id and status = 'pending';
    end if;
  end if;

  perform public.notify_user(v_order.user_id,
    format('Order %s updated', v_order.order_number),
    format('Items from %s are now %s.',
           (select name from public.shops where id = os.shop_id), p_status),
    'order', '/account/orders/' || os.order_id::text,
    jsonb_build_object('order_id', os.order_id, 'status', p_status));

  perform public.log_audit('order.status_changed', 'order_shop', os.id::text,
    jsonb_build_object('status', os.status), jsonb_build_object('status', p_status));

  return jsonb_build_object('ok', true, 'status', p_status);
end; $$;

grant execute on function public.update_fulfillment_status(uuid, public.order_status, text, text, text)
  to authenticated;

-- ---------------------------------------------------------------------------
-- cancel_order — customer-initiated, only inside the configured window.
-- ---------------------------------------------------------------------------
create or replace function public.cancel_order(p_order_id uuid, p_reason text default null)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  o public.orders%rowtype;
  v_allowed text[];
  os record;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;
  if o.user_id <> auth.uid() and not public.has_permission('orders.write') then
    raise exception 'You do not have access to this order.' using errcode = '42501';
  end if;

  select array(select jsonb_array_elements_text(value -> 'cancel_window_statuses'))
    into v_allowed from public.settings where key = 'orders';

  if not (o.order_status::text = any (v_allowed)) then
    raise exception 'This order can no longer be cancelled.' using errcode = '22023';
  end if;

  for os in select * from public.order_shops
             where order_id = p_order_id and status not in ('cancelled','delivered','refunded','returned')
  loop
    perform public.restore_order_shop_stock(os.id, 'order_cancelled');
    update public.order_shops set status = 'cancelled' where id = os.id;
    update public.shops set total_sales = greatest(total_sales - os.subtotal, 0) where id = os.shop_id;
    perform public.notify_user((select owner_id from public.shops where id = os.shop_id),
      format('Order %s cancelled', o.order_number),
      'The customer cancelled their order.', 'order', '/vendor/orders',
      jsonb_build_object('order_id', o.id));
  end loop;

  update public.orders
     set order_status = 'cancelled', cancelled_at = now(),
         cancelled_reason = nullif(btrim(coalesce(p_reason, '')), ''),
         payment_status = case when payment_status = 'paid' then 'refunded' else payment_status end
   where id = p_order_id;

  update public.payments
     set status = (case when status = 'paid' then 'refunded' else 'failed' end)::public.payment_status,
         refunded_at = case when status = 'paid' then now() else null end
   where order_id = p_order_id;

  -- Give the coupon back so a cancelled order does not burn the customer's use.
  if o.coupon_id is not null then
    update public.coupons set used_count = greatest(used_count - 1, 0) where id = o.coupon_id;
    delete from public.coupon_redemptions where order_id = p_order_id;
  end if;

  insert into public.order_events (order_id, status, message, actor_id)
  values (p_order_id, 'cancelled', coalesce(p_reason, 'Order cancelled by customer'), auth.uid());

  perform public.log_audit('order.cancelled', 'order', p_order_id::text, null,
    jsonb_build_object('reason', p_reason));

  return jsonb_build_object('ok', true);
end; $$;

grant execute on function public.cancel_order(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- get_vendor_order — a vendor sees fulfilment data for THEIR slice only.
-- No cross-shop totals, no other vendors' items.
-- ---------------------------------------------------------------------------
create or replace function public.get_vendor_order(p_order_shop_id uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare os public.order_shops%rowtype; o public.orders%rowtype; v_result jsonb;
begin
  select * into os from public.order_shops where id = p_order_shop_id;
  if not found then raise exception 'Order not found.' using errcode = 'P0002'; end if;
  if not (public.owns_shop(os.shop_id) or public.has_permission('orders.read')) then
    raise exception 'You do not have access to this order.' using errcode = '42501';
  end if;

  select * into o from public.orders where id = os.order_id;

  select jsonb_build_object(
    'order_shop_id', os.id,
    'order_id', o.id,
    'order_number', o.order_number,
    'placed_at', o.created_at,
    'status', os.status,
    'tracking_number', os.tracking_number,
    'courier', os.courier,
    'vendor_note', os.vendor_note,
    'subtotal', os.subtotal,
    'discount', os.discount,
    'total', os.total,
    'payment_method', o.payment_method,
    'payment_status', o.payment_status,
    'customer_name', o.shipping_address_snapshot ->> 'full_name',
    'customer_phone', o.shipping_address_snapshot ->> 'phone',
    'shipping_address', o.shipping_address_snapshot,
    'notes', o.notes,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', oi.id, 'product_id', oi.product_id,
        'name', oi.product_name_snapshot, 'variant', oi.variant_name_snapshot,
        'sku', oi.sku_snapshot, 'image_url', oi.image_url_snapshot,
        'quantity', oi.quantity, 'unit_price', oi.unit_price, 'subtotal', oi.subtotal)
        order by oi.created_at)
      from public.order_items oi where oi.order_shop_id = os.id), '[]'::jsonb)
  ) into v_result;

  return v_result;
end; $$;

grant execute on function public.get_vendor_order(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Cart — server-validated so quantity/stock/visibility cannot be forged.
-- ---------------------------------------------------------------------------
create or replace function public.add_to_cart(
  p_product_id uuid, p_variant_id uuid default null, p_quantity integer default 1)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_cart_id uuid; v_stock integer; v_price numeric; v_track boolean;
  v_backorder boolean; v_has_variants boolean; v_existing integer := 0; v_new_qty integer;
begin
  if auth.uid() is null then
    raise exception 'Please sign in to add items to your cart.' using errcode = '28000';
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 999 then
    raise exception 'Quantity must be between 1 and 999.' using errcode = '22023';
  end if;
  if not public.product_is_public(p_product_id) then
    raise exception 'This product is not available.' using errcode = 'P0002';
  end if;

  select price, stock_quantity, track_inventory, allow_backorder, has_variants
    into v_price, v_stock, v_track, v_backorder, v_has_variants
    from public.products where id = p_product_id;

  if p_variant_id is not null then
    select pv.price, pv.stock_quantity into v_price, v_stock
      from public.product_variants pv
     where pv.id = p_variant_id and pv.product_id = p_product_id and pv.is_active;
    if not found then
      raise exception 'That option is unavailable.' using errcode = 'P0002';
    end if;
  elsif v_has_variants then
    raise exception 'Please choose an option first.' using errcode = '22023';
  end if;

  v_cart_id := public.get_or_create_cart();

  select quantity into v_existing from public.cart_items
   where cart_id = v_cart_id and product_id = p_product_id
     and variant_id is not distinct from p_variant_id;
  v_new_qty := coalesce(v_existing, 0) + p_quantity;

  if v_track and not v_backorder and v_new_qty > v_stock then
    raise exception 'Only % in stock.', v_stock using errcode = '22023';
  end if;

  if v_existing is null then
    insert into public.cart_items (cart_id, product_id, variant_id, quantity, price_snapshot)
    values (v_cart_id, p_product_id, p_variant_id, v_new_qty, v_price);
  else
    update public.cart_items
       set quantity = v_new_qty, price_snapshot = v_price, saved_for_later = false
     where cart_id = v_cart_id and product_id = p_product_id
       and variant_id is not distinct from p_variant_id;
  end if;

  update public.carts set updated_at = now() where id = v_cart_id;

  return jsonb_build_object('ok', true, 'quantity', v_new_qty,
    'count', (select coalesce(sum(quantity), 0) from public.cart_items
               where cart_id = v_cart_id and not saved_for_later));
end; $$;

create or replace function public.set_cart_item_quantity(p_item_id uuid, p_quantity integer)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare it public.cart_items%rowtype; v_stock int; v_track boolean; v_backorder boolean;
begin
  select * into it from public.cart_items ci
   where ci.id = p_item_id and public.owns_cart(ci.cart_id);
  if not found then raise exception 'Cart item not found.' using errcode = 'P0002'; end if;

  if p_quantity <= 0 then
    delete from public.cart_items where id = p_item_id;
    return jsonb_build_object('ok', true, 'removed', true);
  end if;
  if p_quantity > 999 then
    raise exception 'Quantity is too large.' using errcode = '22023';
  end if;

  select p.track_inventory, p.allow_backorder,
         coalesce(v.stock_quantity, p.stock_quantity)
    into v_track, v_backorder, v_stock
    from public.products p
    left join public.product_variants v on v.id = it.variant_id
   where p.id = it.product_id;

  if v_track and not v_backorder and p_quantity > v_stock then
    raise exception 'Only % in stock.', v_stock using errcode = '22023';
  end if;

  update public.cart_items set quantity = p_quantity where id = p_item_id;
  return jsonb_build_object('ok', true, 'quantity', p_quantity);
end; $$;

create or replace function public.toggle_wishlist(p_product_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare v_id uuid; v_exists uuid;
begin
  if auth.uid() is null then
    raise exception 'Please sign in to save items.' using errcode = '28000';
  end if;
  v_id := public.get_or_create_wishlist();
  select id into v_exists from public.wishlist_items
   where wishlist_id = v_id and product_id = p_product_id;
  if v_exists is not null then
    delete from public.wishlist_items where id = v_exists;
    return jsonb_build_object('ok', true, 'saved', false);
  end if;
  if not public.product_is_public(p_product_id) then
    raise exception 'This product is not available.' using errcode = 'P0002';
  end if;
  insert into public.wishlist_items (wishlist_id, product_id) values (v_id, p_product_id);
  return jsonb_build_object('ok', true, 'saved', true);
end; $$;

grant execute on function public.add_to_cart(uuid, uuid, integer),
  public.set_cart_item_quantity(uuid, integer), public.toggle_wishlist(uuid) to authenticated;

create or replace function public.increment_product_view(p_product_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.products set view_count = view_count + 1
   where id = p_product_id and status = 'active';
end; $$;
grant execute on function public.increment_product_view(uuid) to anon, authenticated;

create or replace function public.mark_all_notifications_read()
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare n integer;
begin
  update public.notifications set read = true, read_at = now()
   where user_id = auth.uid() and not read;
  get diagnostics n = row_count;
  return n;
end; $$;
grant execute on function public.mark_all_notifications_read() to authenticated;

-- ---------------------------------------------------------------------------
-- Inventory adjustment (vendor / admin)
-- ---------------------------------------------------------------------------
create or replace function public.adjust_inventory(
  p_product_id uuid, p_variant_id uuid, p_change integer,
  p_reason public.inventory_reason default 'manual_adjustment', p_note text default null)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare v_shop uuid; v_after integer;
begin
  select shop_id into v_shop from public.products where id = p_product_id;
  if v_shop is null then raise exception 'Product not found.' using errcode = 'P0002'; end if;
  if not (public.owns_shop(v_shop) or public.has_permission('products.write')) then
    raise exception 'You do not have access to this product.' using errcode = '42501';
  end if;
  if p_change = 0 then
    raise exception 'Adjustment must be non-zero.' using errcode = '22023';
  end if;

  if p_variant_id is not null then
    update public.product_variants
       set stock_quantity = greatest(stock_quantity + p_change, 0)
     where id = p_variant_id and product_id = p_product_id
    returning stock_quantity into v_after;
    if v_after is null then raise exception 'Variant not found.' using errcode = 'P0002'; end if;
  else
    update public.products
       set stock_quantity = greatest(stock_quantity + p_change, 0)
     where id = p_product_id
    returning stock_quantity into v_after;
  end if;

  insert into public.inventory_movements (
    product_id, variant_id, shop_id, change, stock_after, reason, note, created_by)
  values (p_product_id, p_variant_id, v_shop, p_change, v_after, p_reason, p_note, auth.uid());

  return jsonb_build_object('ok', true, 'stock', v_after);
end; $$;
grant execute on function public.adjust_inventory(uuid, uuid, integer, public.inventory_reason, text)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Vendor onboarding decisions (admin). Role elevation happens ONLY here.
-- ---------------------------------------------------------------------------
create or replace function public.approve_shopkeeper_application(
  p_application_id uuid, p_commission_rate numeric default 0)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare a public.shopkeeper_applications%rowtype; v_slug text; v_base text; v_i int := 1; v_shop_id uuid;
begin
  if not public.has_permission('shops.approve') then
    raise exception 'You do not have permission to approve vendors.' using errcode = '42501';
  end if;
  select * into a from public.shopkeeper_applications where id = p_application_id for update;
  if not found then raise exception 'Application not found.' using errcode = 'P0002'; end if;
  if a.status = 'approved' then
    raise exception 'This application was already approved.' using errcode = '22023';
  end if;

  v_base := coalesce(nullif(public.slugify(a.business_name), ''), 'shop');
  v_slug := v_base;
  while exists (select 1 from public.shops where slug = v_slug) loop
    v_i := v_i + 1; v_slug := v_base || '-' || v_i;
  end loop;

  update public.shopkeeper_applications
     set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now(), rejection_reason = null
   where id = p_application_id;

  update public.profiles set role = 'vendor'
   where id = a.user_id and role = 'customer';

  select id into v_shop_id from public.shops where owner_id = a.user_id;
  if v_shop_id is null then
    insert into public.shops (
      owner_id, application_id, name, slug, description, email, phone, address,
      status, commission_rate, approved_at, approved_by)
    values (a.user_id, a.id, a.business_name, v_slug, a.business_description,
            a.contact_email, a.contact_phone, a.business_address,
            'active', coalesce(p_commission_rate, 0), now(), auth.uid())
    returning id into v_shop_id;
  else
    update public.shops set status = 'active', approved_at = now(), approved_by = auth.uid()
     where id = v_shop_id;
  end if;

  perform public.notify_user(a.user_id, 'Your shop is approved',
    format('Congratulations! %s is now live on the marketplace.', a.business_name),
    'shop', '/vendor', jsonb_build_object('shop_id', v_shop_id));

  perform public.log_audit('vendor.approved', 'shopkeeper_application', p_application_id::text,
    jsonb_build_object('status', a.status), jsonb_build_object('status', 'approved', 'shop_id', v_shop_id));

  return jsonb_build_object('ok', true, 'shop_id', v_shop_id, 'slug', v_slug);
end; $$;

create or replace function public.reject_shopkeeper_application(
  p_application_id uuid, p_reason text)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare a public.shopkeeper_applications%rowtype;
begin
  if not public.has_permission('shops.approve') then
    raise exception 'You do not have permission to review vendor applications.' using errcode = '42501';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'A rejection reason is required.' using errcode = '22023';
  end if;
  select * into a from public.shopkeeper_applications where id = p_application_id for update;
  if not found then raise exception 'Application not found.' using errcode = 'P0002'; end if;

  update public.shopkeeper_applications
     set status = 'rejected', rejection_reason = p_reason,
         reviewed_by = auth.uid(), reviewed_at = now()
   where id = p_application_id;

  perform public.notify_user(a.user_id, 'Vendor application update',
    format('Your application was not approved. Reason: %s', p_reason), 'shop', '/vendor/apply');
  perform public.log_audit('vendor.rejected', 'shopkeeper_application', p_application_id::text,
    null, jsonb_build_object('reason', p_reason));
  return jsonb_build_object('ok', true);
end; $$;

create or replace function public.request_application_info(p_application_id uuid, p_note text)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare a public.shopkeeper_applications%rowtype;
begin
  if not public.has_permission('shops.approve') then
    raise exception 'You do not have permission to review vendor applications.' using errcode = '42501';
  end if;
  select * into a from public.shopkeeper_applications where id = p_application_id for update;
  if not found then raise exception 'Application not found.' using errcode = 'P0002'; end if;

  update public.shopkeeper_applications
     set status = 'more_info_requested', admin_notes = p_note,
         reviewed_by = auth.uid(), reviewed_at = now()
   where id = p_application_id;

  perform public.notify_user(a.user_id, 'More information needed',
    coalesce(p_note, 'Please update your vendor application.'), 'shop', '/vendor/apply');
  perform public.log_audit('vendor.info_requested', 'shopkeeper_application',
    p_application_id::text, null, jsonb_build_object('note', p_note));
  return jsonb_build_object('ok', true);
end; $$;

grant execute on function public.approve_shopkeeper_application(uuid, numeric),
  public.reject_shopkeeper_application(uuid, text),
  public.request_application_info(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Account & shop administration
-- ---------------------------------------------------------------------------
create or replace function public.set_shop_status(
  p_shop_id uuid, p_status public.shop_status, p_reason text default null)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare s public.shops%rowtype;
begin
  if not public.has_permission('shops.approve') then
    raise exception 'You do not have permission to change shop status.' using errcode = '42501';
  end if;
  select * into s from public.shops where id = p_shop_id for update;
  if not found then raise exception 'Shop not found.' using errcode = 'P0002'; end if;

  update public.shops
     set status = p_status,
         suspended_reason = case when p_status = 'suspended' then p_reason else null end,
         approved_at = case when p_status = 'active' then coalesce(approved_at, now()) else approved_at end,
         approved_by = case when p_status = 'active' then coalesce(approved_by, auth.uid()) else approved_by end
   where id = p_shop_id;

  perform public.notify_user(s.owner_id, 'Shop status updated',
    format('Your shop is now %s.%s', p_status,
           case when p_reason is null then '' else ' Reason: ' || p_reason end),
    'shop', '/vendor');
  perform public.log_audit('shop.status_changed', 'shop', p_shop_id::text,
    jsonb_build_object('status', s.status), jsonb_build_object('status', p_status, 'reason', p_reason));
  return jsonb_build_object('ok', true);
end; $$;

create or replace function public.set_user_status(
  p_user_id uuid, p_status public.account_status, p_reason text default null)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare p public.profiles%rowtype;
begin
  if not public.has_permission('users.write') then
    raise exception 'You do not have permission to manage users.' using errcode = '42501';
  end if;
  select * into p from public.profiles where id = p_user_id for update;
  if not found then raise exception 'User not found.' using errcode = 'P0002'; end if;
  if p.role = 'super_admin' and not public.is_super_admin() then
    raise exception 'Only a super admin can modify a super admin account.' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'You cannot change your own account status.' using errcode = '22023';
  end if;

  update public.profiles set status = p_status, suspended_reason = p_reason where id = p_user_id;

  if p_status <> 'active' then
    update public.shops set status = 'suspended' where owner_id = p_user_id and status = 'active';
  end if;

  perform public.notify_user(p_user_id, 'Account status updated',
    format('Your account is now %s.%s', p_status,
           case when p_reason is null then '' else ' Reason: ' || p_reason end), 'account');
  perform public.log_audit('user.status_changed', 'profile', p_user_id::text,
    jsonb_build_object('status', p.status), jsonb_build_object('status', p_status, 'reason', p_reason));
  return jsonb_build_object('ok', true);
end; $$;

create or replace function public.set_user_role(p_user_id uuid, p_role public.app_role)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare p public.profiles%rowtype;
begin
  if not public.is_super_admin() then
    raise exception 'Only a super admin can change roles.' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'You cannot change your own role.' using errcode = '22023';
  end if;
  select * into p from public.profiles where id = p_user_id for update;
  if not found then raise exception 'User not found.' using errcode = 'P0002'; end if;

  update public.profiles set role = p_role where id = p_user_id;
  if p_role not in ('admin','super_admin') then
    delete from public.admin_permissions where user_id = p_user_id;
  end if;

  perform public.log_audit('user.role_changed', 'profile', p_user_id::text,
    jsonb_build_object('role', p.role), jsonb_build_object('role', p_role));
  return jsonb_build_object('ok', true);
end; $$;

create or replace function public.set_admin_permissions(
  p_user_id uuid, p_permissions public.admin_permission[])
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare v_old text[];
begin
  if not public.is_super_admin() then
    raise exception 'Only a super admin can manage permissions.' using errcode = '42501';
  end if;
  select array_agg(permission::text) into v_old from public.admin_permissions where user_id = p_user_id;
  delete from public.admin_permissions where user_id = p_user_id;
  insert into public.admin_permissions (user_id, permission, granted_by)
  select p_user_id, unnest(coalesce(p_permissions, '{}')), auth.uid()
  on conflict do nothing;

  perform public.log_audit('admin.permissions_changed', 'profile', p_user_id::text,
    to_jsonb(v_old), to_jsonb(p_permissions));
  return jsonb_build_object('ok', true);
end; $$;

create or replace function public.moderate_product(
  p_product_id uuid, p_status public.product_status, p_reason text default null)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare pr public.products%rowtype;
begin
  if not public.has_permission('products.moderate') then
    raise exception 'You do not have permission to moderate products.' using errcode = '42501';
  end if;
  select * into pr from public.products where id = p_product_id for update;
  if not found then raise exception 'Product not found.' using errcode = 'P0002'; end if;

  update public.products
     set status = p_status,
         rejection_reason = case when p_status = 'rejected' then p_reason else null end
   where id = p_product_id;

  perform public.notify_user((select owner_id from public.shops where id = pr.shop_id),
    format('Product %s', case when p_status = 'active' then 'approved' else p_status::text end),
    format('"%s" is now %s.%s', pr.name, p_status,
           case when p_reason is null then '' else ' Reason: ' || p_reason end),
    'product', '/vendor/products/' || p_product_id::text || '/edit');

  perform public.log_audit('product.moderated', 'product', p_product_id::text,
    jsonb_build_object('status', pr.status),
    jsonb_build_object('status', p_status, 'reason', p_reason));
  return jsonb_build_object('ok', true);
end; $$;

create or replace function public.moderate_review(
  p_review_id uuid, p_status public.review_status, p_note text default null)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not public.has_permission('reviews.moderate') then
    raise exception 'You do not have permission to moderate reviews.' using errcode = '42501';
  end if;
  update public.reviews
     set status = p_status, moderated_by = auth.uid(), moderation_note = p_note
   where id = p_review_id;
  perform public.log_audit('review.moderated', 'review', p_review_id::text, null,
    jsonb_build_object('status', p_status, 'note', p_note));
  return jsonb_build_object('ok', true);
end; $$;

create or replace function public.resolve_report(
  p_report_id uuid, p_status public.report_status, p_note text default null)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not public.has_permission('reports.write') then
    raise exception 'You do not have permission to resolve reports.' using errcode = '42501';
  end if;
  update public.reports
     set status = p_status, reviewed_by = auth.uid(), reviewed_at = now(), resolution_note = p_note
   where id = p_report_id;
  perform public.log_audit('report.resolved', 'report', p_report_id::text, null,
    jsonb_build_object('status', p_status));
  return jsonb_build_object('ok', true);
end; $$;

grant execute on function
  public.set_shop_status(uuid, public.shop_status, text),
  public.set_user_status(uuid, public.account_status, text),
  public.set_user_role(uuid, public.app_role),
  public.set_admin_permissions(uuid, public.admin_permission[]),
  public.moderate_product(uuid, public.product_status, text),
  public.moderate_review(uuid, public.review_status, text),
  public.resolve_report(uuid, public.report_status, text)
  to authenticated;
