-- ============================================================================
-- Bazario — 0026 · Returns and refunds
-- ============================================================================
-- The order status enum has carried 'returned' and 'refunded' since migration
-- 0001, and the state machine has allowed those transitions since 0010 — but
-- only a vendor or an admin could ever trigger them. A customer had no way to
-- *ask*. That is not a small omission: a marketplace that can take money and
-- cannot give it back is not a finished marketplace.
--
-- The design follows the same rule as checkout: the customer states intent, and
-- the server decides the money. A return request names order lines and a
-- reason; every figure is recomputed from the immutable `order_items` snapshot
-- taken at purchase. A client cannot propose a refund amount, and a vendor
-- cannot approve one larger than what was actually paid for those lines.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- The return window has to be measured from when the goods actually arrived.
-- `order_shops.updated_at` was the obvious candidate and is the wrong one: it
-- moves whenever a vendor edits a tracking number or a note, silently handing
-- the customer a fresh two weeks. So delivery gets its own timestamp, written
-- once, by the state machine.
-- ---------------------------------------------------------------------------
alter table public.order_shops add column if not exists delivered_at timestamptz;

update public.order_shops
   set delivered_at = updated_at
 where status in ('delivered', 'returned', 'refunded') and delivered_at is null;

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
         vendor_note = coalesce(p_note, vendor_note),
         -- Written once, on the first delivery, and never moved again.
         delivered_at = case
           when p_status = 'delivered' and delivered_at is null then now()
           else delivered_at end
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

do $$ begin
  create type public.return_status as enum (
    'requested',   -- customer asked; the shop has not answered yet
    'approved',    -- shop agreed; goods to be sent back
    'rejected',    -- shop declined, with a reason the customer can read
    'in_transit',  -- customer has sent the goods
    'received',    -- shop has them
    'refunded',    -- money returned; terminal
    'cancelled'    -- customer changed their mind; terminal
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.return_reason as enum (
    'damaged', 'wrong_item', 'not_as_described', 'missing_parts',
    'quality', 'arrived_late', 'no_longer_needed', 'other'
  );
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- return_requests — one per sub-order, because a return is settled with a shop
-- and not with the marketplace. A three-shop order can have three independent
-- returns at three different stages.
-- ---------------------------------------------------------------------------
create table if not exists public.return_requests (
  id             uuid primary key default gen_random_uuid(),
  return_number  text not null unique,
  order_id       uuid not null references public.orders (id) on delete cascade,
  order_shop_id  uuid not null references public.order_shops (id) on delete cascade,
  user_id        uuid not null references public.profiles (id) on delete restrict,
  shop_id        uuid not null references public.shops (id) on delete restrict,

  status         public.return_status not null default 'requested',
  reason         public.return_reason not null,
  details        text,

  -- Computed by the server from order_items. Never supplied by a caller.
  refund_amount  numeric(12,2) not null default 0 check (refund_amount >= 0),
  restock        boolean not null default true,

  -- Written by the shop, read by the customer.
  resolution_note text,
  tracking_number text,

  resolved_by    uuid references public.profiles (id) on delete set null,
  resolved_at    timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists public.return_items (
  id              uuid primary key default gen_random_uuid(),
  return_id       uuid not null references public.return_requests (id) on delete cascade,
  order_item_id   uuid not null references public.order_items (id) on delete restrict,
  quantity        integer not null check (quantity > 0),
  -- Snapshot of what that line actually cost, so a later price change cannot
  -- alter a refund that was already agreed.
  unit_price      numeric(12,2) not null check (unit_price >= 0),
  line_refund     numeric(12,2) not null check (line_refund >= 0),
  created_at      timestamptz not null default now(),
  unique (return_id, order_item_id)
);

create index if not exists return_requests_user_idx  on public.return_requests (user_id, created_at desc);
create index if not exists return_requests_shop_idx  on public.return_requests (shop_id, status, created_at desc);
create index if not exists return_requests_order_idx on public.return_requests (order_id);
create index if not exists return_requests_os_idx    on public.return_requests (order_shop_id);
create index if not exists return_requests_open_idx  on public.return_requests (status, created_at desc)
  where status in ('requested', 'approved', 'in_transit', 'received');
create index if not exists return_items_return_idx   on public.return_items (return_id);
create index if not exists return_items_order_item_idx on public.return_items (order_item_id);

drop trigger if exists set_updated_at on public.return_requests;
create trigger set_updated_at before update on public.return_requests
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.return_requests enable row level security;
alter table public.return_items enable row level security;

drop policy if exists return_requests_select on public.return_requests;
create policy return_requests_select on public.return_requests for select to authenticated
  using (
    user_id = auth.uid()
    or public.owns_shop(shop_id)
    or public.has_permission('orders.read')
  );

drop policy if exists return_items_select on public.return_items;
create policy return_items_select on public.return_items for select to authenticated
  using (exists (
    select 1 from public.return_requests r
     where r.id = return_id
       and (r.user_id = auth.uid() or public.owns_shop(r.shop_id)
            or public.has_permission('orders.read'))));

-- No INSERT or UPDATE policy on either table. Every write goes through the
-- functions below, which is what makes "the server decides the money" true
-- rather than aspirational.
grant select on public.return_requests, public.return_items to authenticated;

-- ---------------------------------------------------------------------------
-- Numbering, in the same shape as order numbers.
-- ---------------------------------------------------------------------------
create or replace function public.next_return_number()
returns text language plpgsql volatile security definer set search_path = '' as $$
declare v_no text;
begin
  loop
    v_no := 'RT-' || to_char(now(), 'YYMM') || '-' ||
            lpad((floor(random() * 1000000))::text, 6, '0');
    exit when not exists (select 1 from public.return_requests where return_number = v_no);
  end loop;
  return v_no;
end; $$;

-- ---------------------------------------------------------------------------
-- request_return — the customer's side.
--
-- p_items is [{ "order_item_id": uuid, "quantity": int }, …]. Everything else
-- about the request is derived: which shop, which order, what it is worth.
-- ---------------------------------------------------------------------------
create or replace function public.request_return(
  p_order_shop_id uuid,
  p_reason public.return_reason,
  p_items jsonb,
  p_details text default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_os record;
  v_window int;
  v_enabled boolean;
  v_return_id uuid;
  v_number text;
  v_total numeric(12,2) := 0;
  v_item jsonb;
  v_oi record;
  v_qty int;
  v_already int;
  v_count int := 0;
begin
  if v_uid is null then
    raise exception 'Please sign in to request a return.' using errcode = '28000';
  end if;

  select (value ->> 'returns_enabled')::boolean,
         coalesce((value ->> 'return_window_days')::int, 14)
    into v_enabled, v_window
    from public.settings where key = 'orders';

  if v_enabled is false then
    raise exception 'Returns are not accepted on this marketplace.' using errcode = 'P0001';
  end if;

  select os.*, o.user_id, o.delivered_at, o.order_number
    into v_os
    from public.order_shops os
    join public.orders o on o.id = os.order_id
   where os.id = p_order_shop_id;

  if not found then
    raise exception 'That order could not be found.' using errcode = 'P0002';
  end if;
  if v_os.user_id <> v_uid then
    raise exception 'That is not your order.' using errcode = '42501';
  end if;
  if v_os.status <> 'delivered' then
    raise exception 'You can only return items after they have been delivered.'
      using errcode = 'P0001';
  end if;
  if coalesce(v_os.delivered_at, v_os.updated_at) < now() - make_interval(days => v_window) then
    raise exception 'The % day return window for this order has passed.', v_window
      using errcode = 'P0001';
  end if;

  -- One open return per sub-order keeps the conversation in one place.
  if exists (
    select 1 from public.return_requests
     where order_shop_id = p_order_shop_id
       and status in ('requested', 'approved', 'in_transit', 'received')
  ) then
    raise exception 'There is already an open return for this order.' using errcode = 'P0001';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Choose at least one item to return.' using errcode = '22023';
  end if;

  v_number := public.next_return_number();

  insert into public.return_requests (
    return_number, order_id, order_shop_id, user_id, shop_id, reason, details)
  values (v_number, v_os.order_id, p_order_shop_id, v_uid, v_os.shop_id, p_reason,
          nullif(left(coalesce(p_details, ''), 1000), ''))
  returning id into v_return_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    select oi.* into v_oi
      from public.order_items oi
     where oi.id = (v_item ->> 'order_item_id')::uuid
       and oi.order_shop_id = p_order_shop_id;

    -- Silently skipping a line the customer does not own is safer than telling
    -- them whether that id exists.
    continue when not found;

    v_qty := greatest(coalesce((v_item ->> 'quantity')::int, 1), 1);

    -- Anything already refunded on a previous return cannot be claimed twice.
    select coalesce(sum(ri.quantity), 0) into v_already
      from public.return_items ri
      join public.return_requests r on r.id = ri.return_id
     where ri.order_item_id = v_oi.id
       and r.status not in ('rejected', 'cancelled');

    v_qty := least(v_qty, v_oi.quantity - v_already);
    continue when v_qty <= 0;

    insert into public.return_items (return_id, order_item_id, quantity, unit_price, line_refund)
    values (v_return_id, v_oi.id, v_qty, v_oi.unit_price,
            round(v_oi.unit_price * v_qty, 2));

    v_total := v_total + round(v_oi.unit_price * v_qty, 2);
    v_count := v_count + 1;
  end loop;

  if v_count = 0 then
    -- Nothing survived validation, so leave no half-built request behind.
    delete from public.return_requests where id = v_return_id;
    raise exception 'None of those items can be returned. They may already be part of a return.'
      using errcode = '22023';
  end if;

  update public.return_requests set refund_amount = v_total where id = v_return_id;

  perform public.notify_user(
    (select owner_id from public.shops where id = v_os.shop_id),
    'Return requested',
    format('%s asked to return %s item(s) from order %s.',
           coalesce((select full_name from public.profiles where id = v_uid), 'A customer'),
           v_count, v_os.order_number),
    'order', '/vendor/returns',
    jsonb_build_object('return_id', v_return_id, 'return_number', v_number));

  perform public.log_audit('return.requested', 'return_request', v_return_id::text, null,
    jsonb_build_object('order_shop_id', p_order_shop_id, 'items', v_count, 'amount', v_total));

  return jsonb_build_object(
    'ok', true, 'id', v_return_id, 'return_number', v_number,
    'items', v_count, 'refund_amount', v_total);
end; $$;

grant execute on function public.request_return(uuid, public.return_reason, jsonb, text)
  to authenticated;

-- ---------------------------------------------------------------------------
-- cancel_return — the customer changing their mind, while it is still open.
-- ---------------------------------------------------------------------------
create or replace function public.cancel_return(p_return_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_r record;
begin
  select * into v_r from public.return_requests where id = p_return_id;
  if not found or v_r.user_id <> auth.uid() then
    raise exception 'That return could not be found.' using errcode = 'P0002';
  end if;
  if v_r.status not in ('requested', 'approved') then
    raise exception 'This return can no longer be cancelled.' using errcode = 'P0001';
  end if;

  update public.return_requests
     set status = 'cancelled', resolved_at = now()
   where id = p_return_id;

  perform public.log_audit('return.cancelled', 'return_request', p_return_id::text, null, null);
  return jsonb_build_object('ok', true);
end; $$;
grant execute on function public.cancel_return(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- resolve_return — the shop's (or an admin's) side.
--
-- Refunding is the only transition that moves money and stock, and it is the
-- only one that touches the order. The refund figure is never taken from the
-- caller: it is whatever the accepted lines were actually worth.
-- ---------------------------------------------------------------------------
create or replace function public.resolve_return(
  p_return_id uuid,
  p_status public.return_status,
  p_note text default null,
  p_restock boolean default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_r record;
  v_allowed boolean;
  v_item record;
  v_paid numeric(12,2);
  v_refunded numeric(12,2);
  v_after integer;
begin
  select * into v_r from public.return_requests where id = p_return_id;
  if not found then
    raise exception 'That return could not be found.' using errcode = 'P0002';
  end if;

  if not (public.owns_shop(v_r.shop_id) or public.has_permission('orders.write')) then
    raise exception 'You do not have permission to resolve this return.' using errcode = '42501';
  end if;

  -- The same shape of state machine the order fulfilment flow uses: forward
  -- only, and no skipping past the step that puts goods back in the warehouse.
  v_allowed := case v_r.status
    when 'requested'  then p_status in ('approved', 'rejected')
    when 'approved'   then p_status in ('in_transit', 'received', 'refunded', 'rejected')
    when 'in_transit' then p_status in ('received', 'refunded')
    when 'received'   then p_status in ('refunded', 'rejected')
    else false
  end;

  if not v_allowed then
    raise exception 'A return cannot go from % to %.', v_r.status, p_status
      using errcode = 'P0001';
  end if;

  if p_status = 'refunded' then
    -- Restocking is the shop's call, and defaults to yes: goods came back.
    if coalesce(p_restock, v_r.restock) then
      for v_item in
        select ri.quantity, oi.product_id, oi.variant_id
          from public.return_items ri
          join public.order_items oi on oi.id = ri.order_item_id
         where ri.return_id = p_return_id
      loop
        update public.products
           set stock_quantity = stock_quantity + v_item.quantity,
               sold_count = greatest(sold_count - v_item.quantity, 0)
         where id = v_item.product_id and track_inventory
        returning stock_quantity into v_after;

        if v_item.variant_id is not null then
          update public.product_variants
             set stock_quantity = stock_quantity + v_item.quantity
           where id = v_item.variant_id
          returning stock_quantity into v_after;
        end if;

        -- A product that does not track inventory has nothing to put back, so
        -- there is no movement to record either.
        if v_after is not null then
          insert into public.inventory_movements (
            product_id, variant_id, shop_id, change, stock_after, reason, reference_id, note)
          values (v_item.product_id, v_item.variant_id, v_r.shop_id, v_item.quantity,
                  v_after, 'order_returned', p_return_id, 'Returned by customer');
          v_after := null;
        end if;
      end loop;
    end if;

    update public.order_shops set status = 'returned' where id = v_r.order_shop_id;
    perform public.recompute_order_status(v_r.order_id);

    -- Whether the whole order is now refunded, or only part of it.
    select total into v_paid from public.orders where id = v_r.order_id;
    select coalesce(sum(refund_amount), 0) into v_refunded
      from public.return_requests
     where order_id = v_r.order_id and status = 'refunded';
    v_refunded := v_refunded + v_r.refund_amount;

    update public.orders
       set payment_status = case
             when v_refunded >= v_paid then 'refunded'::public.payment_status
             else 'partially_refunded'::public.payment_status end
     where id = v_r.order_id;

    update public.payments
       set status = 'refunded', refunded_at = now()
     where order_id = v_r.order_id and v_refunded >= v_paid;
  end if;

  update public.return_requests
     set status = p_status,
         resolution_note = coalesce(nullif(left(coalesce(p_note, ''), 1000), ''), resolution_note),
         restock = coalesce(p_restock, restock),
         resolved_by = auth.uid(),
         resolved_at = case when p_status in ('rejected', 'refunded') then now() else resolved_at end
   where id = p_return_id;

  perform public.notify_user(v_r.user_id,
    case p_status
      when 'approved'   then 'Return approved'
      when 'rejected'   then 'Return declined'
      when 'in_transit' then 'Return on its way'
      when 'received'   then 'Return received'
      when 'refunded'   then 'Refund issued'
      else 'Return updated' end,
    case p_status
      when 'approved' then format('Send the items back and we will refund %s once they arrive.', v_r.refund_amount)
      when 'rejected' then coalesce(nullif(p_note, ''), 'The shop could not accept this return.')
      when 'refunded' then format('%s has been refunded for return %s.', v_r.refund_amount, v_r.return_number)
      else format('Return %s is now %s.', v_r.return_number, p_status) end,
    'order', '/account/returns',
    jsonb_build_object('return_id', p_return_id, 'status', p_status));

  perform public.log_audit('return.' || p_status, 'return_request', p_return_id::text,
    jsonb_build_object('status', v_r.status),
    jsonb_build_object('status', p_status, 'amount', v_r.refund_amount));

  return jsonb_build_object('ok', true, 'status', p_status);
end; $$;

grant execute on function public.resolve_return(uuid, public.return_status, text, boolean)
  to authenticated;

-- ---------------------------------------------------------------------------
-- returnable_items — what a customer may still send back, and why not.
-- One call answers the whole "can I return this?" question, so the UI never
-- has to reimplement the rules and get them subtly different.
-- ---------------------------------------------------------------------------
create or replace function public.returnable_items(p_order_shop_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_os record; v_window int; v_enabled boolean; v_reason text; v_deadline timestamptz;
begin
  select (value ->> 'returns_enabled')::boolean,
         coalesce((value ->> 'return_window_days')::int, 14)
    into v_enabled, v_window from public.settings where key = 'orders';

  select os.*, o.user_id into v_os
    from public.order_shops os join public.orders o on o.id = os.order_id
   where os.id = p_order_shop_id;

  if not found or v_os.user_id <> auth.uid() then
    return jsonb_build_object('eligible', false, 'reason', 'not_found', 'items', '[]'::jsonb);
  end if;

  v_deadline := coalesce(v_os.delivered_at, v_os.updated_at) + make_interval(days => v_window);

  v_reason := case
    when v_enabled is false then 'returns_disabled'
    when v_os.status <> 'delivered' then 'not_delivered'
    when now() > v_deadline then 'window_closed'
    when exists (select 1 from public.return_requests
                  where order_shop_id = p_order_shop_id
                    and status in ('requested','approved','in_transit','received'))
      then 'already_open'
    else null end;

  return jsonb_build_object(
    'eligible', v_reason is null,
    'reason', v_reason,
    'window_days', v_window,
    'deadline', v_deadline,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'order_item_id', oi.id,
        'product_id', oi.product_id,
        'name', oi.product_name_snapshot,
        'variant', oi.variant_name_snapshot,
        'image_url', oi.image_url_snapshot,
        'unit_price', oi.unit_price,
        'ordered', oi.quantity,
        'already_returned', coalesce(prev.qty, 0),
        'returnable', greatest(oi.quantity - coalesce(prev.qty, 0), 0)) order by oi.created_at)
        from public.order_items oi
        left join lateral (
          select sum(ri.quantity) as qty
            from public.return_items ri
            join public.return_requests r on r.id = ri.return_id
           where ri.order_item_id = oi.id and r.status not in ('rejected','cancelled')
        ) prev on true
       where oi.order_shop_id = p_order_shop_id), '[]'::jsonb));
end; $$;

grant execute on function public.returnable_items(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Settings: returns are on by default, with a two-week window, and both are
-- editable from /admin/settings like every other commerce rule.
-- ---------------------------------------------------------------------------
update public.settings
   set value = value || jsonb_build_object('returns_enabled', true, 'return_window_days', 14)
 where key = 'orders'
   and not (value ? 'return_window_days');
