-- ============================================================================
-- Bazario — 0036 · Loyalty points and referrals
-- ============================================================================
-- The two retention mechanics every large marketplace runs, built with the same
-- rule the earnings ledger follows: **points are a ledger, not a balance
-- column.** A single mutable number is impossible to audit and impossible to
-- explain to a customer who thinks it is wrong. Every row here says what
-- happened, when, and against which order.
--
-- Points are money-adjacent, so they inherit the money rules:
--
--   - Awarded only when an order is genuinely paid *and* delivered, and
--     reversed if it is later refunded.
--   - Held until the return window closes, exactly like vendor earnings — a
--     customer who orders, earns, redeems and returns must not end up ahead.
--   - Redeemed server-side. `place_order()` reads the balance itself; the
--     browser says how many points to spend and the database decides whether
--     they exist.
-- ============================================================================

do $$ begin
  create type public.point_reason as enum (
    'order_earned', 'order_reversed', 'referral_bonus', 'referred_bonus',
    'redeemed', 'redemption_refunded', 'signup_bonus', 'adjustment', 'expired'
  );
exception when duplicate_object then null; end $$;

create table if not exists public.loyalty_ledger (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  points      integer not null,           -- negative for redemption or reversal
  reason      public.point_reason not null,
  order_id    uuid references public.orders (id) on delete set null,
  note        text,
  -- Points are not spendable until the order that earned them can no longer be
  -- returned. Same hold as vendor earnings, for the same reason.
  available_at timestamptz not null default now(),
  expires_at  timestamptz,
  created_at  timestamptz not null default now()
);

create index if not exists loyalty_user_idx on public.loyalty_ledger (user_id, created_at desc);
create index if not exists loyalty_balance_idx on public.loyalty_ledger (user_id, available_at);
-- One earn row per order, so a repeated trigger cannot pay twice.
create unique index if not exists loyalty_order_earn_idx
  on public.loyalty_ledger (order_id, reason)
  where reason in ('order_earned', 'referral_bonus', 'referred_bonus');

alter table public.loyalty_ledger enable row level security;

drop policy if exists loyalty_own on public.loyalty_ledger;
create policy loyalty_own on public.loyalty_ledger for select to authenticated
  using (user_id = auth.uid() or public.has_permission('users.read'));
grant select on public.loyalty_ledger to authenticated;

-- ---------------------------------------------------------------------------
-- Referrals. A code per account, and a record of who used whose.
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists referral_code text unique,
  add column if not exists referred_by uuid references public.profiles (id) on delete set null;

create index if not exists profiles_referred_by_idx on public.profiles (referred_by);

create or replace function public.ensure_referral_code(p_user_id uuid default null)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := coalesce(p_user_id, auth.uid()); v_code text; v_existing text;
begin
  if v_uid is null then
    raise exception 'Please sign in.' using errcode = '28000';
  end if;
  if v_uid <> auth.uid() and not public.has_permission('users.read') then
    raise exception 'You cannot read that account.' using errcode = '42501';
  end if;

  select referral_code into v_existing from public.profiles where id = v_uid;
  if v_existing is not null then return v_existing; end if;

  loop
    -- Unambiguous alphabet: no O/0 or I/1, because these get read aloud and
    -- typed from a screenshot.
    v_code := upper(translate(
      substr(encode(extensions.gen_random_bytes(6), 'base64'), 1, 7),
      '+/=OI01l', 'XYZWABCD'));
    exit when not exists (select 1 from public.profiles where referral_code = v_code);
  end loop;

  update public.profiles set referral_code = v_code where id = v_uid;
  return v_code;
end; $$;

grant execute on function public.ensure_referral_code(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- apply_referral — claiming somebody's code.
-- ---------------------------------------------------------------------------
create or replace function public.apply_referral(p_code text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_referrer uuid; me record; v_cfg jsonb; v_bonus int;
begin
  if v_uid is null then
    raise exception 'Please sign in.' using errcode = '28000';
  end if;

  select * into me from public.profiles where id = v_uid;
  if me.referred_by is not null then
    raise exception 'You have already used a referral code.' using errcode = 'P0001';
  end if;

  select id into v_referrer from public.profiles
   where referral_code = upper(btrim(p_code)) and status = 'active';

  if v_referrer is null then
    raise exception 'That referral code is not valid.' using errcode = 'P0002';
  end if;
  if v_referrer = v_uid then
    raise exception 'You cannot refer yourself.' using errcode = 'P0001';
  end if;

  -- An account created before the referrer's is almost certainly a farming
  -- attempt: the referral is meant to bring somebody new.
  if me.created_at < (select created_at from public.profiles where id = v_referrer) then
    raise exception 'Referral codes are for new accounts.' using errcode = 'P0001';
  end if;

  update public.profiles set referred_by = v_referrer where id = v_uid;

  select value into v_cfg from public.settings where key = 'loyalty';
  v_bonus := coalesce((v_cfg ->> 'referred_bonus')::int, 0);

  -- The joiner's bonus lands now; the referrer's waits for a real first order,
  -- which is what stops a referral programme becoming a signup farm.
  if v_bonus > 0 then
    insert into public.loyalty_ledger (user_id, points, reason, note)
    values (v_uid, v_bonus, 'referred_bonus', 'Welcome bonus for joining by referral');
  end if;

  return jsonb_build_object('ok', true, 'bonus', v_bonus);
end; $$;

grant execute on function public.apply_referral(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Earning. Awarded on delivery of a paid order, held for the return window.
-- ---------------------------------------------------------------------------
create or replace function public.award_order_points(p_order_id uuid)
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare
  o record; v_cfg jsonb; v_rate numeric; v_points int; v_window int;
  v_referrer uuid; v_ref_bonus int;
begin
  select * into o from public.orders where id = p_order_id;
  if not found or o.payment_status <> 'paid' or o.order_status <> 'delivered' then
    return 0;
  end if;
  if exists (select 1 from public.loyalty_ledger
              where order_id = p_order_id and reason = 'order_earned') then
    return 0;                                   -- already paid out
  end if;

  select value into v_cfg from public.settings where key = 'loyalty';
  if not coalesce((v_cfg ->> 'enabled')::boolean, false) then return 0; end if;

  v_rate := coalesce((v_cfg ->> 'points_per_unit')::numeric, 0);
  -- Points are earned on goods, not on delivery: a courier fee is not spending
  -- with the marketplace.
  v_points := floor(greatest(o.subtotal - o.discount, 0) * v_rate);
  if v_points <= 0 then return 0; end if;

  select coalesce((value ->> 'return_window_days')::int, 14) into v_window
    from public.settings where key = 'orders';

  insert into public.loyalty_ledger (user_id, points, reason, order_id, available_at, expires_at)
  values (o.user_id, v_points, 'order_earned', p_order_id,
          coalesce(o.delivered_at, now()) + make_interval(days => v_window),
          case when coalesce((v_cfg ->> 'expiry_days')::int, 0) > 0
               then now() + make_interval(days => (v_cfg ->> 'expiry_days')::int)
               else null end);

  -- The referrer is paid on their invitee's *first* delivered order.
  select referred_by into v_referrer from public.profiles where id = o.user_id;
  if v_referrer is not null then
    v_ref_bonus := coalesce((v_cfg ->> 'referrer_bonus')::int, 0);
    if v_ref_bonus > 0
       and not exists (select 1 from public.loyalty_ledger
                        where user_id = v_referrer and reason = 'referral_bonus'
                          and note = 'first order by ' || o.user_id::text) then
      insert into public.loyalty_ledger (user_id, points, reason, order_id, note, available_at)
      values (v_referrer, v_ref_bonus, 'referral_bonus', p_order_id,
              'first order by ' || o.user_id::text,
              coalesce(o.delivered_at, now()) + make_interval(days => v_window));

      perform public.notify_user(v_referrer, 'Referral bonus earned',
        format('Someone you invited placed their first order. %s points are on the way.', v_ref_bonus),
        'account', '/account/rewards', jsonb_build_object('points', v_ref_bonus));
    end if;
  end if;

  perform public.notify_user(o.user_id, 'Points earned',
    format('You earned %s points on order %s.', v_points, o.order_number),
    'account', '/account/rewards',
    jsonb_build_object('points', v_points, 'order_id', p_order_id));

  return v_points;
end; $$;

create or replace function public.on_order_delivered_points()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.order_status = 'delivered' and new.payment_status = 'paid' then
    perform public.award_order_points(new.id);
  end if;

  -- A refunded order gives its points back, or a customer could order, earn,
  -- redeem and return at a profit.
  if new.payment_status in ('refunded', 'partially_refunded')
     and coalesce(old.payment_status, 'pending') not in ('refunded', 'partially_refunded') then
    insert into public.loyalty_ledger (user_id, points, reason, order_id, note)
    select new.user_id, -l.points, 'order_reversed', new.id, 'Order refunded'
      from public.loyalty_ledger l
     where l.order_id = new.id and l.reason = 'order_earned'
       and not exists (select 1 from public.loyalty_ledger r
                        where r.order_id = new.id and r.reason = 'order_reversed');
  end if;

  return new;
end; $$;

drop trigger if exists award_points on public.orders;
create trigger award_points after update of order_status, payment_status on public.orders
  for each row execute function public.on_order_delivered_points();

-- ---------------------------------------------------------------------------
-- loyalty_balance — spendable, held, and lifetime.
-- ---------------------------------------------------------------------------
create or replace function public.loyalty_balance(p_user_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := coalesce(p_user_id, auth.uid()); v_cfg jsonb;
begin
  if v_uid is null then
    raise exception 'Please sign in.' using errcode = '28000';
  end if;
  if v_uid <> auth.uid() and not public.has_permission('users.read') then
    raise exception 'You cannot read that balance.' using errcode = '42501';
  end if;

  select value into v_cfg from public.settings where key = 'loyalty';

  return (
    select jsonb_build_object(
      'available', coalesce(sum(points) filter (
        where available_at <= now() and (expires_at is null or expires_at > now())), 0),
      'pending', coalesce(sum(points) filter (where available_at > now()), 0),
      'lifetime_earned', coalesce(sum(points) filter (where points > 0), 0),
      'lifetime_spent', abs(coalesce(sum(points) filter (where points < 0), 0)),
      'next_available_at', min(available_at) filter (where available_at > now()),
      'next_expiry', min(expires_at) filter (where expires_at > now() and points > 0),
      'enabled', coalesce((v_cfg ->> 'enabled')::boolean, false),
      -- How many taka one point is worth when redeemed.
      'point_value', coalesce((v_cfg ->> 'point_value')::numeric, 0),
      'min_redeem', coalesce((v_cfg ->> 'min_redeem')::int, 0))
      from public.loyalty_ledger where user_id = v_uid);
end; $$;

grant execute on function public.loyalty_balance(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- redeem_points — called by place_order, never by a browser.
--
-- The caller says how many points to spend; this decides whether they exist,
-- caps the discount, and writes the negative ledger row. It returns the money
-- value so checkout can subtract it.
-- ---------------------------------------------------------------------------
create or replace function public.redeem_points(
  p_user_id uuid, p_points integer, p_order_id uuid, p_max_value numeric)
returns numeric language plpgsql volatile security definer set search_path = '' as $$
declare v_cfg jsonb; v_available int; v_value numeric; v_min int; v_points int;
begin
  if p_points is null or p_points <= 0 then return 0; end if;

  select value into v_cfg from public.settings where key = 'loyalty';
  if not coalesce((v_cfg ->> 'enabled')::boolean, false) then return 0; end if;

  select coalesce(sum(points), 0) into v_available
    from public.loyalty_ledger
   where user_id = p_user_id and available_at <= now()
     and (expires_at is null or expires_at > now());

  v_min := coalesce((v_cfg ->> 'min_redeem')::int, 0);
  v_points := least(p_points, v_available);
  if v_points < v_min then return 0; end if;

  v_value := round(v_points * coalesce((v_cfg ->> 'point_value')::numeric, 0), 2);

  -- Points may not exceed the order, and may not pay the delivery fee — the
  -- courier is owed real money.
  if v_value > p_max_value then
    v_value := p_max_value;
    v_points := ceil(v_value / nullif((v_cfg ->> 'point_value')::numeric, 0));
  end if;

  if v_points <= 0 or v_value <= 0 then return 0; end if;

  insert into public.loyalty_ledger (user_id, points, reason, order_id, note)
  values (p_user_id, -v_points, 'redeemed', p_order_id,
          format('Redeemed against order for %s', v_value));

  return v_value;
end; $$;

revoke all on function public.redeem_points(uuid, integer, uuid, numeric)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Settings. Off by default: a loyalty programme is a financial commitment and
-- should be switched on deliberately.
-- ---------------------------------------------------------------------------
insert into public.settings (key, value, description, is_public)
values ('loyalty',
        jsonb_build_object(
          'enabled', false,
          -- 1 point per 100 spent.
          'points_per_unit', 0.01,
          -- Each point is worth 1 unit of currency when redeemed.
          'point_value', 1,
          'min_redeem', 100,
          'expiry_days', 365,
          'referrer_bonus', 200,
          'referred_bonus', 100),
        'Loyalty points and referral rewards', true)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Checkout can spend points.
--
-- `place_order()` gains one parameter — how many points the shopper *asked* to
-- spend. What actually happens is decided here: `redeem_points()` checks the
-- balance, the minimum, and the cap, and returns a money value. A browser
-- sending 999999 gets whatever it really has, and never more than the goods
-- are worth.
--
-- Points may not pay the delivery fee, because the courier is owed real money.
-- ---------------------------------------------------------------------------
do $$
declare v_src text;
begin
  select pg_get_functiondef(p.oid) into v_src
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'place_order';

  -- Widen the signature.
  v_src := replace(v_src,
    'p_notes text DEFAULT NULL::text)',
    'p_notes text DEFAULT NULL::text, p_redeem_points integer DEFAULT 0)');
  v_src := replace(v_src,
    'p_notes text DEFAULT NULL::text)'::text,
    'p_notes text DEFAULT NULL::text, p_redeem_points integer DEFAULT 0)');

  -- A place to hold the redeemed value.
  v_src := replace(v_src,
    '  v_tax        numeric := 0;',
    '  v_tax        numeric := 0;' || chr(10) ||
    '  v_points_value numeric := 0;');

  -- Spend the points after the total is known, and take them off it. The order
  -- id is not available yet, so the ledger row is written just below.
  v_src := replace(v_src,
    '  v_total := greatest(v_subtotal - v_discount + v_delivery + v_tax, 0);',
    '  v_total := greatest(v_subtotal - v_discount + v_delivery + v_tax, 0);' || chr(10) || chr(10) ||
    '  -- Points reduce the goods, never the delivery fee: the courier is owed' || chr(10) ||
    '  -- real money. Capped at what the shopper genuinely holds.' || chr(10) ||
    '  if coalesce(p_redeem_points, 0) > 0 then' || chr(10) ||
    '    v_points_value := public.redeem_points(' || chr(10) ||
    '      v_uid, p_redeem_points, null, greatest(v_subtotal - v_discount, 0));' || chr(10) ||
    '    v_total := greatest(v_total - v_points_value, 0);' || chr(10) ||
    '  end if;');

  -- Attach the redemption to the order once it exists, so a customer can see
  -- which order spent the points.
  v_src := replace(v_src,
    '  insert into public.order_events (order_id, status, message, actor_id)' || chr(10) ||
    '  values (v_order_id, ''pending'', ''Order placed'', v_uid);',
    '  if v_points_value > 0 then' || chr(10) ||
    '    update public.loyalty_ledger set order_id = v_order_id' || chr(10) ||
    '     where user_id = v_uid and reason = ''redeemed'' and order_id is null;' || chr(10) ||
    '  end if;' || chr(10) || chr(10) ||
    '  insert into public.order_events (order_id, status, message, actor_id)' || chr(10) ||
    '  values (v_order_id, ''pending'', ''Order placed'', v_uid);');

  -- Report it back so checkout can show what the points were worth.
  v_src := replace(v_src,
    '''tax'', v_tax, ''total'', v_total);',
    '''tax'', v_tax, ''points_value'', v_points_value, ''total'', v_total);');

  if v_src not like '%redeem_points%' or v_src not like '%p_redeem_points%' then
    raise exception 'place_order does not match what migration 0036 expects; update it.';
  end if;

  execute v_src;
end $$;

-- The old four-argument signature still exists and would now be ambiguous with
-- the new default, so it goes. Everything calls the widened one.
drop function if exists public.place_order(uuid, text, text, text);

grant execute on function public.place_order(uuid, text, text, text, integer) to authenticated;
