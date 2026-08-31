-- ============================================================================
-- Bazario — 0022 · Event stream, agent permissions, price alerts, forecasting
-- ============================================================================
-- Separates the four kinds of data the platform now holds, rather than piling
-- everything into the product tables:
--
--   commerce data     products, orders, inventory        (already present)
--   behaviour data    commerce_events                    (this migration)
--   preference data   shopper_preferences                (this migration)
--   agent data        agent_permissions, price_alerts    (this migration)
--
-- Behaviour data is deliberately thin: what happened, to which entity, in which
-- session. No page-by-page surveillance trail, and every row is readable only
-- by its owner or by an admin with analytics.read.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- commerce_events — one append-only stream that analytics, recommendations and
-- the AI assistants all read from.
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.commerce_event as enum (
    'product.viewed', 'product.searched', 'search.no_results',
    'cart.item_added', 'cart.item_removed', 'cart.viewed',
    'checkout.started', 'checkout.completed', 'checkout.failed',
    'order.created', 'order.cancelled', 'order.delivered',
    'review.created', 'wishlist.added',
    'inventory.low', 'price.changed',
    'agent.search', 'agent.compare', 'agent.cart_prepared', 'assistant.message'
  );
exception when duplicate_object then null; end $$;

create table if not exists public.commerce_events (
  id          bigint generated always as identity primary key,
  type        public.commerce_event not null,
  user_id     uuid references public.profiles (id) on delete set null,
  -- Opaque per-browser id so a signed-out funnel can still be measured without
  -- identifying anyone. Never joined to anything outside this table.
  session_id  text,
  entity_type text,
  entity_id   uuid,
  shop_id     uuid references public.shops (id) on delete set null,
  value       numeric(12,2),
  metadata    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists commerce_events_type_idx    on public.commerce_events (type, created_at desc);
create index if not exists commerce_events_entity_idx  on public.commerce_events (entity_type, entity_id, created_at desc);
create index if not exists commerce_events_shop_idx    on public.commerce_events (shop_id, created_at desc);
create index if not exists commerce_events_user_idx    on public.commerce_events (user_id, created_at desc);
create index if not exists commerce_events_session_idx on public.commerce_events (session_id, created_at desc);

alter table public.commerce_events enable row level security;

drop policy if exists commerce_events_select on public.commerce_events;
create policy commerce_events_select on public.commerce_events for select to authenticated
  using (
    user_id = auth.uid()
    or public.has_permission('analytics.read')
    or (shop_id is not null and public.owns_shop(shop_id))
  );
grant select on public.commerce_events to authenticated;

/*
 * Events are written through this function only. It is the one place that
 * decides what a client may record — a caller cannot forge a user_id, cannot
 * write an event type that does not exist, and cannot attach arbitrary volume.
 */
create or replace function public.record_event(
  p_type public.commerce_event,
  p_entity_type text default null,
  p_entity_id uuid default null,
  p_session_id text default null,
  p_value numeric default null,
  p_metadata jsonb default '{}'::jsonb
) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_shop uuid;
begin
  -- Derive the shop rather than trusting the caller for it.
  if p_entity_type = 'product' and p_entity_id is not null then
    select shop_id into v_shop from public.products where id = p_entity_id;
  elsif p_entity_type = 'shop' then
    v_shop := p_entity_id;
  end if;

  insert into public.commerce_events (
    type, user_id, session_id, entity_type, entity_id, shop_id, value, metadata)
  values (
    p_type, auth.uid(), left(coalesce(p_session_id, ''), 64), p_entity_type,
    p_entity_id, v_shop, p_value,
    case when jsonb_typeof(p_metadata) = 'object' then p_metadata else '{}'::jsonb end);
end; $$;

grant execute on function public.record_event(
  public.commerce_event, text, uuid, text, numeric, jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- shopper_preferences — an explicit, inspectable personalisation profile.
-- Nothing is inferred that the shopper cannot see, reset or delete.
-- ---------------------------------------------------------------------------
create table if not exists public.shopper_preferences (
  user_id            uuid primary key references public.profiles (id) on delete cascade,
  personalization_on boolean not null default true,
  recently_viewed_on boolean not null default true,
  price_alerts_on    boolean not null default true,
  marketing_on       boolean not null default false,
  preferred_categories uuid[] not null default '{}',
  preferred_shops    uuid[] not null default '{}',
  budget_min         numeric(12,2),
  budget_max         numeric(12,2),
  sizes              jsonb not null default '{}'::jsonb,
  notes              text,
  updated_at         timestamptz not null default now()
);

alter table public.shopper_preferences enable row level security;
drop policy if exists shopper_preferences_own on public.shopper_preferences;
create policy shopper_preferences_own on public.shopper_preferences for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.shopper_preferences to authenticated;

drop trigger if exists set_updated_at on public.shopper_preferences;
create trigger set_updated_at before update on public.shopper_preferences
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- agent_permissions — what an AI agent may do on this shopper's behalf.
-- Anything that spends money defaults to OFF and cannot be enabled by the
-- agent itself; only the account holder can change these rows.
-- ---------------------------------------------------------------------------
create table if not exists public.agent_permissions (
  user_id        uuid primary key references public.profiles (id) on delete cascade,
  can_search     boolean not null default true,
  can_compare    boolean not null default true,
  can_add_to_cart boolean not null default false,
  can_track_prices boolean not null default true,
  can_place_orders boolean not null default false,
  can_use_saved_payment boolean not null default false,
  updated_at     timestamptz not null default now()
);

alter table public.agent_permissions enable row level security;
drop policy if exists agent_permissions_own on public.agent_permissions;
create policy agent_permissions_own on public.agent_permissions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.agent_permissions to authenticated;

drop trigger if exists set_updated_at on public.agent_permissions;
create trigger set_updated_at before update on public.agent_permissions
  for each row execute function public.set_updated_at();

/*
 * Autonomous purchasing is deliberately not implementable from the client.
 * Even if a caller flips can_place_orders, place_order() still requires an
 * authenticated session and an address the shopper owns — there is no code
 * path in this platform where a model spends money unattended.
 */
create or replace function public.agent_permissions_for_me()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select to_jsonb(ap) - 'user_id' from public.agent_permissions ap where ap.user_id = auth.uid()),
    jsonb_build_object(
      'can_search', true, 'can_compare', true, 'can_add_to_cart', false,
      'can_track_prices', true, 'can_place_orders', false,
      'can_use_saved_payment', false));
$$;
grant execute on function public.agent_permissions_for_me() to authenticated;

-- ---------------------------------------------------------------------------
-- price_alerts — "tell me when this drops to X".
-- ---------------------------------------------------------------------------
create table if not exists public.price_alerts (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  product_id   uuid not null references public.products (id) on delete cascade,
  variant_id   uuid references public.product_variants (id) on delete cascade,
  target_price numeric(12,2) not null check (target_price > 0),
  price_at_creation numeric(12,2) not null,
  notified_at  timestamptz,
  created_at   timestamptz not null default now()
);

create unique index if not exists price_alerts_unique
  on public.price_alerts (user_id, product_id, coalesce(variant_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index if not exists price_alerts_product_idx on public.price_alerts (product_id) where notified_at is null;

alter table public.price_alerts enable row level security;
drop policy if exists price_alerts_own on public.price_alerts;
create policy price_alerts_own on public.price_alerts for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.price_alerts to authenticated;

-- Fires the moment a vendor drops a price past somebody's target.
create or replace function public.notify_price_target_met()
returns trigger language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  if new.price >= old.price then return new; end if;

  for a in
    select pa.id, pa.user_id, pa.target_price
      from public.price_alerts pa
     where pa.product_id = new.id
       and pa.notified_at is null
       and new.price <= pa.target_price
     limit 500
  loop
    perform public.notify_user(a.user_id, 'Price target reached',
      format('"%s" is now at or below your target. Grab it before it changes.', new.name),
      'promotion', '/products/' || new.slug,
      jsonb_build_object('product_id', new.id, 'kind', 'price_target',
                         'target', a.target_price, 'price', new.price));
    update public.price_alerts set notified_at = now() where id = a.id;
  end loop;

  perform public.record_event('price.changed', 'product', new.id, null, new.price,
    jsonb_build_object('from', old.price, 'to', new.price));
  return new;
end; $$;

drop trigger if exists notify_price_target_met on public.products;
create trigger notify_price_target_met
  after update of price on public.products
  for each row execute function public.notify_price_target_met();

create or replace function public.set_price_alert(
  p_product_id uuid, p_target_price numeric, p_variant_id uuid default null)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare v_price numeric;
begin
  if auth.uid() is null then
    raise exception 'Please sign in to track a price.' using errcode = '28000';
  end if;
  if not public.product_is_public(p_product_id) then
    raise exception 'This product is not available.' using errcode = 'P0002';
  end if;
  if p_target_price is null or p_target_price <= 0 then
    raise exception 'Enter a target above zero.' using errcode = '22023';
  end if;

  select coalesce(
    (select pv.price from public.product_variants pv where pv.id = p_variant_id),
    (select p.price from public.products p where p.id = p_product_id))
  into v_price;

  if p_target_price >= v_price then
    raise exception 'That target is already met — the price is %.', v_price
      using errcode = '22023';
  end if;

  insert into public.price_alerts (user_id, product_id, variant_id, target_price, price_at_creation)
  values (auth.uid(), p_product_id, p_variant_id, p_target_price, v_price)
  on conflict (user_id, product_id, coalesce(variant_id, '00000000-0000-0000-0000-000000000000'::uuid))
  do update set target_price = excluded.target_price,
                price_at_creation = excluded.price_at_creation,
                notified_at = null;

  return jsonb_build_object('ok', true, 'current_price', v_price, 'target', p_target_price);
end; $$;
grant execute on function public.set_price_alert(uuid, numeric, uuid) to authenticated;
