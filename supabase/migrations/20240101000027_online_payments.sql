-- ============================================================================
-- Bazario — 0027 · Online payments
-- ============================================================================
-- Until now the only way to pay was cash on delivery: `place_order()` created
-- the order, wrote a `pending` payment row, and the courier settled it. That is
-- a complete flow, but it is the *only* complete flow, and a marketplace that
-- cannot take money online cannot sell to anyone who will not meet a courier.
--
-- This migration adds the half that was missing, provider-neutral, so that
-- integrating a real gateway is one adapter file and no schema change.
--
-- The money rules, which are the whole point:
--
--   1. **A callback is a claim, not a fact.** `settle_payment()` re-reads the
--      order total from `orders` and refuses to settle when the amount the
--      gateway reports does not match it. A callback saying "paid 1" against a
--      12,500 order is recorded and rejected, not honoured.
--
--   2. **Settlement is idempotent.** Gateways retry webhooks — that is normal,
--      not an error. Settling the same reference twice is a no-op that returns
--      the same answer, so a retry storm cannot double-confirm an order.
--
--   3. **Nothing client-side can settle anything.** Every write here is
--      SECURITY DEFINER and granted to `service_role` only. The browser can
--      *start* a payment; only a verified server-to-server callback finishes
--      one.
--
--   4. **Unpaid orders release their stock.** Stock is decremented when the
--      order is created, so an abandoned online payment would hold inventory
--      hostage forever. `expire_unpaid_orders()` cancels them on a schedule and
--      puts the stock back, reusing the same path a customer cancellation uses.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- payments — the extra columns a redirect-based gateway needs.
-- ---------------------------------------------------------------------------
alter table public.payments
  add column if not exists provider_ref text,           -- the gateway's own id
  add column if not exists checkout_url text,           -- hosted page to send the shopper to
  add column if not exists expires_at    timestamptz,
  add column if not exists verified_at   timestamptz,   -- when we confirmed it server-to-server
  add column if not exists attempts      integer not null default 0,
  add column if not exists fee           numeric(12,2), -- what the gateway kept
  add column if not exists raw           jsonb not null default '{}'::jsonb;

-- One gateway reference maps to exactly one payment. This is the constraint
-- that makes webhook retries safe rather than merely unlikely.
create unique index if not exists payments_provider_ref_key
  on public.payments (provider, provider_ref)
  where provider_ref is not null;

create index if not exists payments_order_idx  on public.payments (order_id, created_at desc);
create index if not exists payments_unpaid_idx on public.payments (status, expires_at)
  where status = 'pending';

-- ---------------------------------------------------------------------------
-- payment_events — append-only record of every interaction with a gateway.
--
-- Money reconciliation is impossible without this. When a customer says they
-- paid and the order says otherwise, the answer is in here: what arrived, when,
-- whether the signature verified, and why it was accepted or refused.
-- ---------------------------------------------------------------------------
create table if not exists public.payment_events (
  id          bigint generated always as identity primary key,
  payment_id  uuid references public.payments (id) on delete set null,
  order_id    uuid references public.orders (id) on delete set null,
  provider    text not null,
  provider_ref text,
  kind        text not null,           -- session_created | webhook | verified | rejected | refund
  outcome     text not null,           -- ok | mismatch | duplicate | unknown_order | error
  amount      numeric(12,2),
  message     text,
  payload     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists payment_events_order_idx on public.payment_events (order_id, created_at desc);
create index if not exists payment_events_ref_idx   on public.payment_events (provider, provider_ref);

alter table public.payment_events enable row level security;

-- Customers never see this; it exists for operators and for reconciliation.
drop policy if exists payment_events_admin on public.payment_events;
create policy payment_events_admin on public.payment_events for select to authenticated
  using (public.has_permission('orders.read'));
grant select on public.payment_events to authenticated;

-- ---------------------------------------------------------------------------
-- begin_payment — the shopper's side. Says "I want to pay for this order".
--
-- Returns what the server needs to open a session with the gateway. It does not
-- talk to the gateway itself: that is the adapter's job, off in Node, where the
-- API key lives.
-- ---------------------------------------------------------------------------
create or replace function public.begin_payment(p_order_id uuid, p_provider text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  o public.orders%rowtype;
  v_payment public.payments%rowtype;
  v_profile record;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;
  if o.user_id <> auth.uid() then
    raise exception 'That is not your order.' using errcode = '42501';
  end if;
  if o.payment_status = 'paid' then
    raise exception 'This order is already paid.' using errcode = 'P0001';
  end if;
  if o.order_status in ('cancelled', 'refunded', 'returned') then
    raise exception 'This order is closed.' using errcode = 'P0001';
  end if;

  select full_name, email, phone into v_profile
    from public.profiles where id = o.user_id;

  -- Reuse the open attempt if there is one; otherwise start another. `attempts`
  -- is the number of times the shopper has been sent to the gateway, which is
  -- worth knowing when a payment keeps failing.
  select * into v_payment
    from public.payments
   where order_id = p_order_id and provider = p_provider and status = 'pending'
   order by created_at desc limit 1;

  if found then
    update public.payments
       set attempts = attempts + 1, updated_at = now()
     where id = v_payment.id
    returning * into v_payment;
  else
    insert into public.payments (order_id, provider, amount, currency, status, attempts, metadata)
    values (p_order_id, p_provider, o.total, o.currency, 'pending', 1,
            jsonb_build_object('order_number', o.order_number))
    returning * into v_payment;
  end if;

  update public.orders set payment_method = p_provider where id = p_order_id;

  return jsonb_build_object(
    'payment_id', v_payment.id,
    'order_id', o.id,
    'order_number', o.order_number,
    'amount', o.total,
    'currency', o.currency,
    'attempts', v_payment.attempts,
    'customer', jsonb_build_object(
      'name', coalesce(v_profile.full_name, o.shipping_address_snapshot ->> 'full_name'),
      'email', coalesce(o.contact_email, v_profile.email),
      'phone', coalesce(o.contact_phone, v_profile.phone)));
end; $$;

grant execute on function public.begin_payment(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- record_payment_session — the adapter reporting back what the gateway said.
-- Service role only: it writes the URL the shopper is about to be sent to.
-- ---------------------------------------------------------------------------
create or replace function public.record_payment_session(
  p_payment_id uuid,
  p_provider_ref text,
  p_checkout_url text,
  p_expires_at timestamptz default null,
  p_raw jsonb default '{}'::jsonb
) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_order uuid;
begin
  update public.payments
     set provider_ref = p_provider_ref,
         checkout_url = p_checkout_url,
         expires_at = coalesce(p_expires_at, now() + interval '1 hour'),
         raw = p_raw,
         updated_at = now()
   where id = p_payment_id
  returning order_id into v_order;

  insert into public.payment_events (
    payment_id, order_id, provider, provider_ref, kind, outcome, payload)
  select p_payment_id, v_order, provider, p_provider_ref, 'session_created', 'ok', p_raw
    from public.payments where id = p_payment_id;
end; $$;

revoke all on function public.record_payment_session(uuid, text, text, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.record_payment_session(uuid, text, text, timestamptz, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- settle_payment — the only way an order becomes paid.
--
-- Called from a webhook handler that has already verified the request came from
-- the gateway. This function does the second half of that job: it checks the
-- money. Signature verification proves *who* is talking; the amount check
-- proves *what* they are entitled to change.
-- ---------------------------------------------------------------------------
create or replace function public.settle_payment(
  p_provider text,
  p_provider_ref text,
  p_status text,               -- 'paid' | 'failed'
  p_amount numeric,
  p_transaction_id text default null,
  p_currency text default null,
  p_fee numeric default null,
  p_raw jsonb default '{}'::jsonb
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  o public.orders%rowtype;
  v_tolerance numeric := 0.01;   -- gateways round; a paisa either way is fine
begin
  select * into v_payment
    from public.payments
   where provider = p_provider and provider_ref = p_provider_ref
   for update;

  if not found then
    insert into public.payment_events (provider, provider_ref, kind, outcome, amount, message, payload)
    values (p_provider, p_provider_ref, 'webhook', 'unknown_order', p_amount,
            'No payment matches this reference.', p_raw);
    return jsonb_build_object('ok', false, 'reason', 'unknown_reference');
  end if;

  -- Idempotency. A gateway that retries is behaving correctly; settling twice
  -- would not be.
  if v_payment.status = 'paid' then
    insert into public.payment_events (
      payment_id, order_id, provider, provider_ref, kind, outcome, amount, message, payload)
    values (v_payment.id, v_payment.order_id, p_provider, p_provider_ref, 'webhook', 'duplicate',
            p_amount, 'Already settled; ignored.', p_raw);
    return jsonb_build_object('ok', true, 'duplicate', true, 'order_id', v_payment.order_id);
  end if;

  select * into o from public.orders where id = v_payment.order_id for update;

  if p_status = 'paid' then
    -- The check that matters. Never take the callback's word for the amount.
    if p_amount is null or abs(p_amount - o.total) > v_tolerance then
      insert into public.payment_events (
        payment_id, order_id, provider, provider_ref, kind, outcome, amount, message, payload)
      values (v_payment.id, o.id, p_provider, p_provider_ref, 'webhook', 'mismatch', p_amount,
              format('Gateway reported %s against an order total of %s.', p_amount, o.total), p_raw);

      update public.payments
         set status = 'failed',
             failure_reason = 'Amount did not match the order total.',
             raw = p_raw, updated_at = now()
       where id = v_payment.id;

      return jsonb_build_object('ok', false, 'reason', 'amount_mismatch',
                                'expected', o.total, 'received', p_amount);
    end if;

    if p_currency is not null and upper(p_currency) <> upper(o.currency) then
      insert into public.payment_events (
        payment_id, order_id, provider, provider_ref, kind, outcome, amount, message, payload)
      values (v_payment.id, o.id, p_provider, p_provider_ref, 'webhook', 'mismatch', p_amount,
              format('Gateway reported %s against an order in %s.', p_currency, o.currency), p_raw);
      return jsonb_build_object('ok', false, 'reason', 'currency_mismatch');
    end if;

    update public.payments
       set status = 'paid', transaction_id = coalesce(p_transaction_id, transaction_id),
           fee = p_fee, paid_at = now(), verified_at = now(), raw = p_raw, updated_at = now()
     where id = v_payment.id;

    update public.orders
       set payment_status = 'paid',
           order_status = case when order_status = 'pending' then 'confirmed' else order_status end
     where id = o.id;

    -- Sub-orders that were waiting on payment can start being packed.
    update public.order_shops
       set status = 'confirmed'
     where order_id = o.id and status = 'pending';

    insert into public.order_events (order_id, status, message)
    values (o.id, 'confirmed', format('Payment received via %s.', p_provider));

    perform public.notify_user(o.user_id, 'Payment received',
      format('We have received your payment for order %s. The shops are preparing it now.',
             o.order_number),
      'payment', '/account/orders/' || o.id::text,
      jsonb_build_object('order_id', o.id, 'amount', o.total));

    insert into public.payment_events (
      payment_id, order_id, provider, provider_ref, kind, outcome, amount, payload)
    values (v_payment.id, o.id, p_provider, p_provider_ref, 'verified', 'ok', p_amount, p_raw);

    return jsonb_build_object('ok', true, 'order_id', o.id, 'order_number', o.order_number);
  end if;

  -- Anything that is not a success is a failure. The order stays pending so the
  -- shopper can try again; `expire_unpaid_orders()` cleans up if they do not.
  update public.payments
     set status = 'failed',
         failure_reason = coalesce(p_raw ->> 'message', 'The gateway reported a failure.'),
         raw = p_raw, updated_at = now()
   where id = v_payment.id;

  insert into public.payment_events (
    payment_id, order_id, provider, provider_ref, kind, outcome, amount, payload)
  values (v_payment.id, o.id, p_provider, p_provider_ref, 'webhook', 'ok', p_amount, p_raw);

  return jsonb_build_object('ok', true, 'status', 'failed', 'order_id', o.id);
end; $$;

revoke all on function public.settle_payment(text, text, text, numeric, text, text, numeric, jsonb)
  from public, anon, authenticated;
grant execute on function public.settle_payment(text, text, text, numeric, text, text, numeric, jsonb)
  to service_role;

-- ---------------------------------------------------------------------------
-- payment_status_for — what the return page shows.
--
-- The shopper comes back from the gateway on a URL they could have typed
-- themselves, so nothing on it is trusted. This reads the truth from our own
-- tables instead.
-- ---------------------------------------------------------------------------
create or replace function public.payment_status_for(p_order_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare o public.orders%rowtype; v_payment public.payments%rowtype;
begin
  select * into o from public.orders where id = p_order_id;
  if not found or o.user_id <> auth.uid() then
    return jsonb_build_object('found', false);
  end if;

  select * into v_payment from public.payments
   where order_id = p_order_id order by created_at desc limit 1;

  return jsonb_build_object(
    'found', true,
    'order_number', o.order_number,
    'order_status', o.order_status,
    'payment_status', o.payment_status,
    'total', o.total,
    'method', o.payment_method,
    'attempts', coalesce(v_payment.attempts, 0),
    'failure_reason', v_payment.failure_reason,
    -- A payment can still be in flight: some gateways confirm out of band, so
    -- "not paid yet" and "failed" are different answers.
    'settled', o.payment_status = 'paid');
end; $$;

grant execute on function public.payment_status_for(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- expire_unpaid_orders — the cron that stops abandoned payments holding stock.
-- ---------------------------------------------------------------------------
create or replace function public.expire_unpaid_orders(p_minutes integer default 60)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare o record; v_count integer := 0; os record;
begin
  for o in
    select ord.* from public.orders ord
     where ord.payment_status = 'pending'
       and ord.order_status = 'pending'
       -- Cash on delivery has nothing to expire: it is settled by the courier.
       and ord.payment_method <> 'cod'
       and ord.created_at < now() - make_interval(mins => greatest(p_minutes, 5))
     limit 200
  loop
    for os in select id from public.order_shops where order_id = o.id and status <> 'cancelled'
    loop
      perform public.restore_order_shop_stock(os.id, 'order_cancelled');
    end loop;

    update public.order_shops set status = 'cancelled' where order_id = o.id;
    update public.orders
       set order_status = 'cancelled', payment_status = 'failed',
           cancelled_at = now(),
           cancelled_reason = 'Payment was not completed in time.'
     where id = o.id;
    update public.payments set status = 'failed',
           failure_reason = 'Payment window expired.'
     where order_id = o.id and status = 'pending';

    if o.coupon_id is not null then
      update public.coupons set used_count = greatest(used_count - 1, 0) where id = o.coupon_id;
      delete from public.coupon_redemptions where order_id = o.id;
    end if;

    insert into public.order_events (order_id, status, message)
    values (o.id, 'cancelled', 'Cancelled automatically: payment was not completed.');

    perform public.notify_user(o.user_id, 'Order cancelled',
      format('Order %s was cancelled because payment was not completed. Nothing was charged.',
             o.order_number),
      'order', '/account/orders/' || o.id::text, '{}'::jsonb);

    v_count := v_count + 1;
  end loop;

  return jsonb_build_object('expired', v_count, 'window_minutes', p_minutes);
end; $$;

revoke all on function public.expire_unpaid_orders(integer) from public, anon, authenticated;
grant execute on function public.expire_unpaid_orders(integer) to service_role;

-- ---------------------------------------------------------------------------
-- Settings: which gateway is live, and how long a shopper has to pay.
-- Editable at /admin/settings like every other commerce rule.
-- ---------------------------------------------------------------------------
insert into public.settings (key, value, description, is_public)
values ('payments',
        jsonb_build_object(
          'cod_enabled', true,
          'online_enabled', false,
          'provider', 'piprapay',
          'payment_window_minutes', 60),
        'Which payment methods checkout offers', true)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- place_order accepted 'cod' and nothing else, hard-coded. That was correct
-- when cash was the only method; now it would reject every online payment the
-- platform is configured to take.
--
-- The allowlist moves into settings, so enabling a gateway is an administrator
-- action rather than a deployment. The check stays in the database, because a
-- method the platform has switched off must be refused whatever the browser
-- sends.
-- ---------------------------------------------------------------------------
create or replace function public.payment_method_allowed(p_method text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  select value into v from public.settings where key = 'payments';

  if p_method = 'cod' then
    return coalesce((v ->> 'cod_enabled')::boolean, true);
  end if;

  -- Exactly one online gateway is live at a time, named in settings. Anything
  -- else is refused even if an adapter for it happens to be compiled in.
  return coalesce((v ->> 'online_enabled')::boolean, false)
     and p_method = coalesce(v ->> 'provider', '');
end; $$;

grant execute on function public.payment_method_allowed(text) to anon, authenticated;

do $$
declare v_src text;
begin
  -- Patch the one line rather than restating the whole 250-line function: a
  -- copy would drift from 0009 the moment either changed.
  select pg_get_functiondef(p.oid) into v_src
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'place_order';

  v_src := replace(
    v_src,
    'if p_payment_method not in (''cod'') then',
    'if not public.payment_method_allowed(p_payment_method) then');

  if v_src not like '%payment_method_allowed%' then
    raise exception 'place_order no longer contains the expected payment-method check; update migration 0027.';
  end if;

  execute v_src;
end $$;
