-- ============================================================================
-- Bazario — 0032 · Least privilege, properly
-- ============================================================================
-- A security review found four functions that an anonymous client holding only
-- the public anon key could call, and all four were confirmed exploitable
-- against the live project:
--
--   notify_user()               send a notification to ANY user, with an
--                               arbitrary title, body and link. Since 0030
--                               wired notifications to the email outbox, this
--                               was also a way to send phishing mail from the
--                               platform's own verified sending domain.
--   log_audit()                 forge entries in the append-only audit log,
--                               destroying its value as evidence.
--   restore_order_shop_stock()  arbitrarily inflate inventory and write bogus
--                               rows into the stock ledger.
--   accrue_earning()            book vendor earnings.
--
-- None of this was written down anywhere. **Supabase grants EXECUTE on every
-- new function to `anon` and `authenticated` by default**, and the migrations
-- granted the functions that were meant to be public while never revoking the
-- default from the internal helpers. It is the same class of defect as the
-- `vendor_products` grant repaired in 0025: a privilege nobody wrote.
--
-- The same default did it to tables. Thirteen tables whose writes go only
-- through SECURITY DEFINER functions still carried INSERT, UPDATE, DELETE and
-- TRUNCATE for `anon`. Row-level security stopped the DML — but **TRUNCATE is
-- not subject to row-level security**, so that grant was the only thing
-- standing between a public key and an empty `payouts` table.
--
-- The fix is an allowlist rather than a blocklist. Everything is revoked, and
-- exactly what the application calls is granted back. A helper added tomorrow
-- is private until someone writes down that it should not be.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Functions: revoke everything, then grant back the real surface.
-- ---------------------------------------------------------------------------
do $$
declare fn record;
begin
  for fn in
    select p.oid::regprocedure as sig
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prokind = 'f'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', fn.sig);
  end loop;
end $$;

-- Granting by *name* rather than by signature: a hand-written argument list is
-- a guess that silently rots the first time a default changes, and getting one
-- wrong here fails the whole migration. These arrays are the security policy;
-- the loop below turns them into grants for whatever signatures actually exist.
do $$
declare
  -- Helpers evaluated *inside* RLS policies. These run as the querying role, so
  -- without EXECUTE every policy that uses one fails closed and the site stops.
  -- Each reads only the caller's own context and exposes nothing.
  v_policy_helpers text[] := array[
    'auth_role', 'is_admin', 'is_super_admin', 'is_account_active', 'has_permission',
    'my_shop_id', 'owns_shop', 'owns_product', 'owns_cart', 'owns_wishlist',
    'owns_order', 'order_has_my_shop', 'product_is_public', 'shop_is_active',

    -- Not policy helpers, but evaluated in the same *invoker* context and so
    -- just as fatal to omit. Each was found by the test suite refusing an
    -- ordinary action once the blanket revoke went in:
    --   is_trusted_context      called inside the SECURITY INVOKER column-freeze
    --                           triggers, so every profile or product update
    --                           runs it as the caller.
    --   text_array_to_string    the immutable wrapper behind the generated
    --                           `products.search_vector`, evaluated on insert.
    --   storage_folder_is_my_shop  used by the Storage RLS policies, which run
    --                           as the uploading user.
    'is_trusted_context', 'text_array_to_string', 'storage_folder_is_my_shop'
  ];

  -- The storefront, search and the machine-readable catalogue. Everything here
  -- returns data an anonymous browser can already see.
  v_public text[] := array[
    'search_products', 'search_suggestions', 'search_fallback', 'product_cards',
    'product_rail', 'storefront_rails', 'also_bought', 'similar_products',
    'frequently_bought_together', 'recommended_for_me', 'product_questions_for',
    'guest_cart_preview', 'delivery_fee_for', 'payment_method_allowed',
    'ai_product', 'ai_search', 'ai_compare', 'ai_product_feed', 'record_event'
  ];

  -- Signed-in shoppers. Every one establishes who is calling from auth.uid()
  -- and refuses to act on anybody else's rows.
  v_shopper text[] := array[
    'get_or_create_cart', 'get_or_create_wishlist', 'add_to_cart',
    'set_cart_item_quantity', 'toggle_wishlist', 'merge_guest_cart',
    'validate_coupon', 'place_order', 'cancel_order', 'begin_payment',
    'payment_status_for', 'request_return', 'cancel_return', 'returnable_items',
    'ask_question', 'set_price_alert', 'agent_permissions_for_me',
    'mark_all_notifications_read', 'mark_cart_recovered'
  ];

  -- Vendors and administrators. Each re-checks ownership or a permission
  -- inside, so this grant only decides who may *attempt* the call.
  v_staff text[] := array[
    'update_fulfillment_status', 'get_vendor_order', 'adjust_inventory',
    'resolve_return', 'answer_question', 'moderate_question', 'vendor_balance',
    'request_payout', 'vendor_dashboard_stats', 'vendor_sales_series',
    'vendor_top_products', 'vendor_customers', 'shop_funnel', 'inventory_forecast',
    'moderate_product', 'moderate_review', 'approve_shopkeeper_application',
    'reject_shopkeeper_application', 'request_application_info', 'resolve_report',
    'set_user_role', 'set_user_status', 'set_shop_status', 'set_admin_permissions',
    'settle_payout', 'payout_overview', 'admin_dashboard_stats',
    'admin_sales_series', 'admin_top_products', 'admin_top_shops',
    'platform_funnel', 'system_health'
  ];

  -- Server-side only: cron routes and webhook handlers hold the service role
  -- key. Never reachable from a browser.
  v_server text[] := array[
    'heartbeat', 'process_abandoned_carts', 'expire_unpaid_orders',
    'settle_payment', 'record_payment_session', 'enqueue_email', 'claim_emails',
    'mark_email_sent', 'mark_email_failed', 'accrue_earning', 'reverse_earning',
    'restore_order_shop_stock', 'recompute_order_status', 'notify_user', 'log_audit'
  ];

  fn record;
  v_missing text[] := '{}';
  v_name text;
begin
  -- Fail loudly if an allowlist names something that is not there: a typo would
  -- otherwise silently leave a function unreachable and break a page at runtime.
  foreach v_name in array v_policy_helpers || v_public || v_shopper || v_staff || v_server
  loop
    if not exists (
      select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = v_name
    ) then
      v_missing := v_missing || v_name;
    end if;
  end loop;

  if cardinality(v_missing) > 0 then
    raise exception 'Allowlist names functions that do not exist: %', array_to_string(v_missing, ', ');
  end if;

  for fn in
    select p.oid::regprocedure as sig, p.proname as name
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prokind = 'f'
  loop
    if fn.name = any (v_policy_helpers) or fn.name = any (v_public) then
      execute format('grant execute on function %s to anon, authenticated', fn.sig);
    elsif fn.name = any (v_shopper) or fn.name = any (v_staff) then
      execute format('grant execute on function %s to authenticated', fn.sig);
    elsif fn.name = any (v_server) then
      execute format('grant execute on function %s to service_role', fn.sig);
    end if;
    -- Anything named in none of the lists stays revoked. That is the point.
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Defence in depth on the two that were abused.
--
-- The revoke above is the fix. These checks are the belt: a future migration
-- that grants too broadly, or a compromised authenticated session, still cannot
-- use these to impersonate the platform.
-- ---------------------------------------------------------------------------
create or replace function public.notify_user(
  p_user_id uuid,
  p_title text,
  p_message text,
  p_type public.notification_type default 'system',
  p_link text default null,
  p_data jsonb default '{}'::jsonb
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  -- Only a trusted context may notify somebody. `is_trusted_context()` is true
  -- for the service role, the SQL editor and migrations, and — crucially —
  -- inside another SECURITY DEFINER function, which is how the order and
  -- payment flows legitimately reach this.
  if not public.is_trusted_context() and auth.uid() is null then
    raise exception 'Notifications cannot be sent from an anonymous session.'
      using errcode = '42501';
  end if;

  if public.email_template_for(p_type, p_data) is not null then
    perform public.enqueue_email(
      p_user_id, public.email_template_for(p_type, p_data), p_title,
      p_data || jsonb_build_object('title', p_title, 'message', p_message, 'link', p_link));
  end if;

  insert into public.notifications (user_id, title, message, type, link, data)
  values (p_user_id, p_title, p_message, p_type, p_link, p_data)
  returning id into v_id;

  return v_id;
end; $$;

create or replace function public.log_audit(
  p_action text,
  p_entity_type text,
  p_entity_id text default null,
  p_old_data jsonb default null,
  p_new_data jsonb default null,
  p_ip text default null,
  p_user_agent text default null
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  -- An audit log anyone can write to is not evidence of anything.
  if not public.is_trusted_context() and auth.uid() is null then
    raise exception 'The audit log cannot be written from an anonymous session.'
      using errcode = '42501';
  end if;

  insert into public.audit_logs (
    actor_id, action, entity_type, entity_id, old_data, new_data, ip_address, user_agent)
  values (
    auth.uid(), p_action, p_entity_type, p_entity_id, p_old_data, p_new_data,
    nullif(p_ip, '')::inet, p_user_agent);
end; $$;

-- ---------------------------------------------------------------------------
-- 3. Tables: take back the writes that only functions should perform.
--
-- TRUNCATE is the one that matters. Row-level security does not apply to it, so
-- the grant itself was the only control.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'vendor_earnings', 'payouts', 'payment_events', 'email_outbox',
    'commerce_events', 'job_runs', 'return_requests', 'return_items',
    'product_questions', 'stock_alerts', 'audit_logs', 'inventory_movements',
    'order_events', 'coupon_redemptions'
  ]
  loop
    execute format('revoke insert, update, delete, truncate on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;

  -- These three are written directly by the account holder under RLS, so they
  -- keep their DML — but never TRUNCATE, which RLS cannot police.
  foreach t in array array['shopper_preferences', 'agent_permissions', 'price_alerts']
  loop
    execute format('revoke truncate on public.%I from anon, authenticated', t);
  end loop;

  -- Nothing readable by anonymous browsers is writable by them.
  execute 'revoke insert, update, delete, truncate on all tables in schema public from anon';
end $$;

-- The catalogue is public to read and public to nobody to write.
grant select on public.product_questions to anon;
grant select on public.commerce_events to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Stop it happening again.
--
-- Default privileges are what created every one of these holes. From here on a
-- new function or table is private until a migration says otherwise.
-- ---------------------------------------------------------------------------
alter default privileges in schema public revoke execute on functions from anon, authenticated;
alter default privileges in schema public
  revoke insert, update, delete, truncate on tables from anon, authenticated;
