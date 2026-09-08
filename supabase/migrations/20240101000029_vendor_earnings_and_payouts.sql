-- ============================================================================
-- Bazario — 0029 · Vendor earnings and payouts
-- ============================================================================
-- `shops.commission_rate` has existed since migration 0002 and `total_sales`
-- has been incremented on every order, but neither ever became money owed to
-- anybody. A marketplace that takes a customer's payment and has no record of
-- what it owes the seller is not a marketplace — it is a shop with extra steps.
--
-- Three ideas, in order:
--
--   **Earnings are a ledger, not a calculation.** One immutable row per
--   delivered sub-order, holding the commission rate *as it was at the time*.
--   Re-deriving what a vendor is owed by multiplying today's rate against last
--   quarter's orders is how disputes start.
--
--   **Money is held until it cannot be clawed back.** An earning is not
--   available while the customer can still return the goods. The hold is the
--   return window, so the two rules cannot disagree.
--
--   **A refund reverses the earning, it does not delete it.** The original row
--   stays and a negative one is written beside it. A ledger that can be edited
--   is not evidence of anything.
-- ============================================================================

do $$ begin
  create type public.payout_status as enum (
    'requested',   -- the vendor has asked
    'approved',    -- an administrator agreed; funds not yet sent
    'paid',        -- money has left
    'rejected',    -- declined, with a reason
    'failed'       -- the transfer itself failed
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.earning_kind as enum ('sale', 'refund', 'adjustment');
exception when duplicate_object then null; end $$;

-- `payouts.read` and `payouts.write` were added in 0028, which exists purely to
-- commit them: Postgres will not let an enum value be used in the transaction
-- that created it.

-- ---------------------------------------------------------------------------
-- vendor_earnings — the ledger.
-- ---------------------------------------------------------------------------
create table if not exists public.vendor_earnings (
  id             uuid primary key default gen_random_uuid(),
  shop_id        uuid not null references public.shops (id) on delete restrict,
  order_id       uuid not null references public.orders (id) on delete restrict,
  order_shop_id  uuid not null references public.order_shops (id) on delete restrict,
  kind           public.earning_kind not null default 'sale',

  -- What the customer paid this shop, before the platform's cut.
  gross          numeric(12,2) not null,
  -- The rate as it stood when the sale settled. Never re-read from the shop.
  commission_rate numeric(5,2) not null,
  commission     numeric(12,2) not null,
  -- gross - commission. Stored rather than computed so a rounding rule change
  -- cannot silently restate history.
  net            numeric(12,2) not null,

  currency       text not null default 'BDT',
  -- Not payable before this. Set from the return window at accrual time.
  available_at   timestamptz not null,
  payout_id      uuid,
  note           text,
  created_at     timestamptz not null default now()
);

-- One 'sale' row per sub-order. Refunds and adjustments may repeat.
create unique index if not exists vendor_earnings_sale_key
  on public.vendor_earnings (order_shop_id)
  where kind = 'sale';

create index if not exists vendor_earnings_shop_idx on public.vendor_earnings (shop_id, created_at desc);
create index if not exists vendor_earnings_payable_idx
  on public.vendor_earnings (shop_id, available_at)
  where payout_id is null;
create index if not exists vendor_earnings_payout_idx on public.vendor_earnings (payout_id);

-- ---------------------------------------------------------------------------
-- payouts — a batch of earnings paid out together.
-- ---------------------------------------------------------------------------
create table if not exists public.payouts (
  id             uuid primary key default gen_random_uuid(),
  payout_number  text not null unique,
  shop_id        uuid not null references public.shops (id) on delete restrict,
  status         public.payout_status not null default 'requested',
  amount         numeric(12,2) not null check (amount >= 0),
  currency       text not null default 'BDT',
  earning_count  integer not null default 0,

  -- How the vendor wants to be paid. Snapshotted so changing the shop's
  -- details later does not rewrite where past money went.
  method         text,
  destination    jsonb not null default '{}'::jsonb,

  reference      text,          -- the bank or wallet transaction id
  note           text,
  requested_by   uuid references public.profiles (id) on delete set null,
  settled_by     uuid references public.profiles (id) on delete set null,
  requested_at   timestamptz not null default now(),
  settled_at     timestamptz,
  updated_at     timestamptz not null default now()
);

create index if not exists payouts_shop_idx   on public.payouts (shop_id, requested_at desc);
create index if not exists payouts_status_idx on public.payouts (status, requested_at desc);

alter table public.vendor_earnings
  add constraint vendor_earnings_payout_fk
  foreign key (payout_id) references public.payouts (id) on delete set null
  not valid;

drop trigger if exists set_updated_at on public.payouts;
create trigger set_updated_at before update on public.payouts
  for each row execute function public.set_updated_at();

-- Where a shop wants its money sent.
alter table public.shops
  add column if not exists payout_method text,
  add column if not exists payout_details jsonb not null default '{}'::jsonb;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.vendor_earnings enable row level security;
alter table public.payouts enable row level security;

drop policy if exists vendor_earnings_select on public.vendor_earnings;
create policy vendor_earnings_select on public.vendor_earnings for select to authenticated
  using (public.owns_shop(shop_id) or public.has_permission('payouts.read'));

drop policy if exists payouts_select on public.payouts;
create policy payouts_select on public.payouts for select to authenticated
  using (public.owns_shop(shop_id) or public.has_permission('payouts.read'));

-- No INSERT or UPDATE policy on either. A vendor asking to be paid and an
-- administrator agreeing both go through functions that check the arithmetic.
grant select on public.vendor_earnings, public.payouts to authenticated;

-- ---------------------------------------------------------------------------
-- accrue_earning — writes the ledger row when a sub-order is genuinely earned.
--
-- "Earned" means delivered *and* the customer's money actually taken. Cash on
-- delivery settles the whole order on final delivery; an online payment settles
-- at the webhook. Either way `orders.payment_status` is the single test.
-- ---------------------------------------------------------------------------
create or replace function public.accrue_earning(p_order_shop_id uuid)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  os record; o record; s record;
  v_window int; v_commission numeric; v_id uuid;
begin
  select * into os from public.order_shops where id = p_order_shop_id;
  if not found or os.status <> 'delivered' then return null; end if;

  select * into o from public.orders where id = os.order_id;
  if o.payment_status <> 'paid' then return null; end if;

  -- Idempotent: the fulfilment trigger can fire more than once for one delivery.
  if exists (select 1 from public.vendor_earnings
              where order_shop_id = p_order_shop_id and kind = 'sale') then
    return null;
  end if;

  select * into s from public.shops where id = os.shop_id;

  select coalesce((value ->> 'return_window_days')::int, 14) into v_window
    from public.settings where key = 'orders';

  -- The shop is paid on the goods, not on delivery: the courier's fee is not
  -- the vendor's revenue and the platform does not take a cut of it.
  v_commission := round(greatest(os.subtotal - os.discount, 0) * s.commission_rate / 100.0, 2);

  insert into public.vendor_earnings (
    shop_id, order_id, order_shop_id, kind, gross, commission_rate, commission, net,
    currency, available_at)
  values (
    os.shop_id, os.order_id, os.id, 'sale',
    greatest(os.subtotal - os.discount, 0), s.commission_rate, v_commission,
    greatest(os.subtotal - os.discount, 0) - v_commission,
    o.currency,
    -- Held until the customer can no longer send it back.
    coalesce(os.delivered_at, now()) + make_interval(days => v_window))
  returning id into v_id;

  return v_id;
end; $$;

-- ---------------------------------------------------------------------------
-- Accrual happens by trigger, so no code path can deliver an order and forget
-- to record what it owes.
-- ---------------------------------------------------------------------------
create or replace function public.on_order_shop_settled()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'delivered' then
    perform public.accrue_earning(new.id);
  end if;
  return new;
end; $$;

drop trigger if exists accrue_on_delivery on public.order_shops;
create trigger accrue_on_delivery after update of status on public.order_shops
  for each row execute function public.on_order_shop_settled();

-- An order paid *after* delivery (cash handed over last) still has to accrue.
create or replace function public.on_order_paid()
returns trigger language plpgsql security definer set search_path = '' as $$
declare os record;
begin
  if new.payment_status = 'paid' and coalesce(old.payment_status, 'pending') <> 'paid' then
    for os in select id from public.order_shops
               where order_id = new.id and status = 'delivered'
    loop
      perform public.accrue_earning(os.id);
    end loop;
  end if;
  return new;
end; $$;

drop trigger if exists accrue_on_payment on public.orders;
create trigger accrue_on_payment after update of payment_status on public.orders
  for each row execute function public.on_order_paid();

-- ---------------------------------------------------------------------------
-- reverse_earning — what a refund does to the ledger.
-- ---------------------------------------------------------------------------
create or replace function public.reverse_earning(p_order_shop_id uuid, p_amount numeric)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_sale record; os record;
  v_share numeric; v_commission numeric; v_already numeric; v_id uuid;
begin
  select * into v_sale from public.vendor_earnings
   where order_shop_id = p_order_shop_id and kind = 'sale';
  if not found then return null; end if;

  select * into os from public.order_shops where id = p_order_shop_id;

  -- A refund is quoted at what the customer paid for those lines, but the
  -- vendor was credited net of the order's coupon discount. Reversing the
  -- refund figure directly would claw back more than was ever paid out, and a
  -- fully-returned discounted order would leave the vendor owing money. So the
  -- reversal takes the same proportion of the earning that the refund takes of
  -- the sub-order.
  v_share := case
    when os.subtotal > 0 then round(p_amount * (v_sale.gross / os.subtotal), 2)
    else p_amount end;

  -- Several partial returns must never sum to more than the sale.
  select coalesce(-sum(gross), 0) into v_already
    from public.vendor_earnings
   where order_shop_id = p_order_shop_id and kind = 'refund';
  v_share := least(v_share, greatest(v_sale.gross - v_already, 0));

  if v_share <= 0 then return null; end if;

  -- Reversed at the rate the sale was booked at, so the platform returns
  -- exactly the commission it took rather than today's percentage.
  v_commission := round(v_share * v_sale.commission_rate / 100.0, 2);

  insert into public.vendor_earnings (
    shop_id, order_id, order_shop_id, kind, gross, commission_rate, commission, net,
    currency, available_at, note)
  values (
    v_sale.shop_id, v_sale.order_id, p_order_shop_id, 'refund',
    -v_share, v_sale.commission_rate, -v_commission, -(v_share - v_commission),
    v_sale.currency,
    -- Released at the same moment as the sale it reverses. Making a reversal
    -- available immediately would let a refund land in the payable bucket while
    -- its own sale was still on hold, so a shop could show a negative balance
    -- it had never been able to draw against.
    v_sale.available_at,
    format('Reversed by a customer refund of %s', p_amount))
  returning id into v_id;

  return v_id;
end; $$;

-- ---------------------------------------------------------------------------
-- vendor_balance — what a shop is owed, and what it cannot have yet.
-- ---------------------------------------------------------------------------
create or replace function public.vendor_balance(p_shop_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_shop uuid := coalesce(p_shop_id, public.my_shop_id());
begin
  if v_shop is null then
    raise exception 'You do not have a shop yet.' using errcode = 'P0002';
  end if;
  if not (public.owns_shop(v_shop) or public.has_permission('payouts.read')) then
    raise exception 'You cannot read that shop''s balance.' using errcode = '42501';
  end if;

  return (
    select jsonb_build_object(
      'shop_id', v_shop,
      -- Earned, past the return window, not yet in a payout.
      'available', coalesce(sum(net) filter (
        where payout_id is null and available_at <= now()), 0),
      -- Earned but still clawback-able.
      'pending', coalesce(sum(net) filter (
        where payout_id is null and available_at > now()), 0),
      'in_payout', coalesce(sum(net) filter (where payout_id is not null), 0),
      'lifetime_gross', coalesce(sum(gross), 0),
      'lifetime_commission', coalesce(sum(commission), 0),
      'lifetime_net', coalesce(sum(net), 0),
      'next_available_at', min(available_at) filter (
        where payout_id is null and available_at > now()),
      'currency', coalesce(max(currency), 'BDT'))
      from public.vendor_earnings where shop_id = v_shop);
end; $$;

grant execute on function public.vendor_balance(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- request_payout — the vendor asking for the money that is genuinely theirs.
--
-- The amount is never supplied by the caller. It is the sum of the rows the
-- ledger says are available, claimed atomically so two clicks cannot request
-- the same earnings twice.
-- ---------------------------------------------------------------------------
create or replace function public.request_payout(p_note text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_shop uuid := public.my_shop_id();
  s record; v_payout_id uuid; v_number text;
  v_total numeric := 0; v_count integer := 0; v_min numeric;
begin
  if v_shop is null then
    raise exception 'You do not have a shop yet.' using errcode = 'P0002';
  end if;

  select * into s from public.shops where id = v_shop;
  if s.status <> 'active' then
    raise exception 'Your shop is not active.' using errcode = 'P0001';
  end if;

  if exists (select 1 from public.payouts
              where shop_id = v_shop and status in ('requested', 'approved')) then
    raise exception 'You already have a payout in progress.' using errcode = 'P0001';
  end if;

  select coalesce((value ->> 'minimum_payout')::numeric, 0) into v_min
    from public.settings where key = 'payments';

  select coalesce(sum(net), 0), count(*) into v_total, v_count
    from public.vendor_earnings
   where shop_id = v_shop and payout_id is null and available_at <= now();

  if v_count = 0 or v_total <= 0 then
    raise exception 'There is nothing available to pay out yet.' using errcode = 'P0001';
  end if;
  if v_total < coalesce(v_min, 0) then
    raise exception 'The minimum payout is %.', v_min using errcode = 'P0001';
  end if;

  v_number := 'PO-' || to_char(now(), 'YYMM') || '-' ||
              lpad((floor(random() * 1000000))::text, 6, '0');

  insert into public.payouts (
    payout_number, shop_id, amount, currency, earning_count,
    method, destination, note, requested_by)
  values (v_number, v_shop, v_total,
          (select coalesce(max(currency), 'BDT') from public.vendor_earnings where shop_id = v_shop),
          v_count, s.payout_method, s.payout_details,
          nullif(left(coalesce(p_note, ''), 500), ''), auth.uid())
  returning id into v_payout_id;

  -- Claim the rows. The `payout_id is null` predicate is what makes a double
  -- request impossible rather than merely unlikely.
  update public.vendor_earnings
     set payout_id = v_payout_id
   where shop_id = v_shop and payout_id is null and available_at <= now();

  perform public.log_audit('payout.requested', 'payout', v_payout_id::text, null,
    jsonb_build_object('amount', v_total, 'earnings', v_count));

  return jsonb_build_object('ok', true, 'payout_id', v_payout_id,
                            'payout_number', v_number, 'amount', v_total, 'earnings', v_count);
end; $$;

grant execute on function public.request_payout(text) to authenticated;

-- ---------------------------------------------------------------------------
-- settle_payout — an administrator recording what actually happened.
-- ---------------------------------------------------------------------------
create or replace function public.settle_payout(
  p_payout_id uuid,
  p_status public.payout_status,
  p_reference text default null,
  p_note text default null
) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare p record;
begin
  if not public.has_permission('payouts.write') then
    raise exception 'You do not have permission to settle payouts.' using errcode = '42501';
  end if;

  select * into p from public.payouts where id = p_payout_id for update;
  if not found then
    raise exception 'Payout not found.' using errcode = 'P0002';
  end if;
  if p.status in ('paid', 'rejected') then
    raise exception 'This payout is already settled.' using errcode = 'P0001';
  end if;
  if p_status not in ('approved', 'paid', 'rejected', 'failed') then
    raise exception 'A payout cannot be set to %.', p_status using errcode = '22023';
  end if;

  -- Rejected or failed money goes back to the pool so it can be requested
  -- again; approved and paid keep their claim.
  if p_status in ('rejected', 'failed') then
    update public.vendor_earnings set payout_id = null where payout_id = p_payout_id;
  end if;

  update public.payouts
     set status = p_status,
         reference = coalesce(nullif(p_reference, ''), reference),
         note = coalesce(nullif(p_note, ''), note),
         settled_by = auth.uid(),
         settled_at = case when p_status in ('paid', 'rejected') then now() else settled_at end
   where id = p_payout_id;

  perform public.notify_user(
    (select owner_id from public.shops where id = p.shop_id),
    case p_status
      when 'approved' then 'Payout approved'
      when 'paid' then 'You have been paid'
      when 'rejected' then 'Payout declined'
      else 'Payout failed' end,
    case p_status
      when 'paid' then format('%s has been sent for payout %s.', p.amount, p.payout_number)
      when 'rejected' then coalesce(nullif(p_note, ''), 'Your payout request was declined.')
      when 'failed' then 'The transfer failed. The amount is available to request again.'
      else format('Payout %s is approved and will be sent shortly.', p.payout_number) end,
    'payment', '/vendor/payouts',
    jsonb_build_object('payout_id', p_payout_id, 'status', p_status));

  perform public.log_audit('payout.' || p_status, 'payout', p_payout_id::text,
    jsonb_build_object('status', p.status), jsonb_build_object('status', p_status));

  return jsonb_build_object('ok', true, 'status', p_status);
end; $$;

grant execute on function public.settle_payout(uuid, public.payout_status, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Platform-wide view of what is owed.
-- ---------------------------------------------------------------------------
create or replace function public.payout_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_permission('payouts.read') then
    raise exception 'You do not have permission to read payouts.' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'owed_now', coalesce((select sum(net) from public.vendor_earnings
                           where payout_id is null and available_at <= now()), 0),
    'held', coalesce((select sum(net) from public.vendor_earnings
                       where payout_id is null and available_at > now()), 0),
    'requested', coalesce((select sum(amount) from public.payouts where status = 'requested'), 0),
    'approved', coalesce((select sum(amount) from public.payouts where status = 'approved'), 0),
    'paid_total', coalesce((select sum(amount) from public.payouts where status = 'paid'), 0),
    'commission_earned', coalesce((select sum(commission) from public.vendor_earnings), 0),
    'pending_count', (select count(*) from public.payouts where status in ('requested', 'approved')),
    'shops', coalesce((
      select jsonb_agg(row_to_json(t)) from (
        select s.id, s.name, s.slug, s.commission_rate,
               coalesce(sum(e.net) filter (where e.payout_id is null and e.available_at <= now()), 0) as available,
               coalesce(sum(e.net) filter (where e.payout_id is null and e.available_at > now()), 0) as held
          from public.shops s
          join public.vendor_earnings e on e.shop_id = s.id
         group by s.id, s.name, s.slug, s.commission_rate
        having coalesce(sum(e.net) filter (where e.payout_id is null), 0) <> 0
         order by available desc
         limit 100) t), '[]'::jsonb));
end; $$;

grant execute on function public.payout_overview() to authenticated;

-- The minimum a vendor must have accrued before they can ask.
update public.settings
   set value = value || jsonb_build_object('minimum_payout', 500)
 where key = 'payments' and not (value ? 'minimum_payout');

-- ---------------------------------------------------------------------------
-- A refund has to reach the ledger, or the platform keeps commission on money
-- it gave back and the vendor is credited for a sale that did not stick.
--
-- `resolve_return()` from 0026 is patched rather than restated, for the same
-- reason 0027 patched `place_order()`: a copy drifts the moment either changes.
-- ---------------------------------------------------------------------------
do $$
declare v_src text;
begin
  select pg_get_functiondef(p.oid) into v_src
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'resolve_return';

  v_src := replace(
    v_src,
    '    update public.order_shops set status = ''returned'' where id = v_r.order_shop_id;',
    '    -- Give back the commission at the rate the sale was booked at.' || chr(10) ||
    '    perform public.reverse_earning(v_r.order_shop_id, v_r.refund_amount);' || chr(10) ||
    '    update public.order_shops set status = ''returned'' where id = v_r.order_shop_id;');

  if v_src not like '%reverse_earning%' then
    raise exception 'resolve_return no longer contains the expected refund block; update migration 0029.';
  end if;

  execute v_src;
end $$;
