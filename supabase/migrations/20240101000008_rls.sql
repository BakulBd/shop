-- ============================================================================
-- Bazario — 0008 · Row Level Security
-- ============================================================================
-- The database is the authorization boundary. The Next.js app never decides
-- who may read or write a row; it only decides what to render.
--
-- For every table we answer: who owns this row? who may read / insert /
-- update / delete it? Anything not granted here is denied by default.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Additional ownership helpers (SECURITY DEFINER so policies never recurse)
-- ---------------------------------------------------------------------------
create or replace function public.shop_is_active(p_shop_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shops s where s.id = p_shop_id and s.status = 'active');
$$;

create or replace function public.owns_cart(p_cart_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.carts c where c.id = p_cart_id and c.user_id = auth.uid());
$$;

create or replace function public.owns_wishlist(p_wishlist_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.wishlists w where w.id = p_wishlist_id and w.user_id = auth.uid());
$$;

create or replace function public.owns_order(p_order_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.orders o where o.id = p_order_id and o.user_id = auth.uid());
$$;

create or replace function public.order_has_my_shop(p_order_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.order_shops os join public.shops s on s.id = os.shop_id
    where os.order_id = p_order_id and s.owner_id = auth.uid());
$$;

grant execute on function public.shop_is_active(uuid), public.owns_cart(uuid),
  public.owns_wishlist(uuid), public.owns_order(uuid), public.order_has_my_shop(uuid)
  to authenticated, anon;

-- ---------------------------------------------------------------------------
-- Enable RLS everywhere. FORCE also applies policies to the table owner.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'profiles','admin_permissions','shopkeeper_applications','shops','categories',
    'products','product_images','product_variants','inventory_movements',
    'addresses','carts','cart_items','wishlists','wishlist_items',
    'coupons','coupon_redemptions','orders','order_shops','order_items',
    'order_events','payments','reviews','notifications','banners','reports',
    'audit_logs','settings'
  ] loop
    execute format('alter table public.%I enable row level security;', t);
  end loop;
end $$;

-- ===========================================================================
-- PROFILES
-- Owner: the user. Names/avatars are exposed publicly only through the
-- `public_profiles` view below (id, name, avatar — nothing else).
-- ===========================================================================
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.has_permission('users.read'));

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.has_permission('users.write'))
  with check (id = auth.uid() or public.has_permission('users.write'));

drop policy if exists profiles_delete on public.profiles;
create policy profiles_delete on public.profiles for delete to authenticated
  using (public.is_super_admin());
-- No INSERT policy: rows are created by the on_auth_user_created trigger.

create or replace view public.public_profiles
with (security_invoker = false) as
  select id, full_name, avatar_url, created_at from public.profiles where status = 'active';
grant select on public.public_profiles to anon, authenticated;

-- ===========================================================================
-- ADMIN PERMISSIONS — only a super admin may grant or revoke.
-- ===========================================================================
drop policy if exists admin_permissions_select on public.admin_permissions;
create policy admin_permissions_select on public.admin_permissions for select to authenticated
  using (user_id = auth.uid() or public.has_permission('admins.manage'));

drop policy if exists admin_permissions_write on public.admin_permissions;
create policy admin_permissions_write on public.admin_permissions for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

-- ===========================================================================
-- SHOPKEEPER APPLICATIONS
-- ===========================================================================
drop policy if exists applications_select on public.shopkeeper_applications;
create policy applications_select on public.shopkeeper_applications for select to authenticated
  using (user_id = auth.uid() or public.has_permission('shops.read'));

drop policy if exists applications_insert on public.shopkeeper_applications;
create policy applications_insert on public.shopkeeper_applications for insert to authenticated
  with check (user_id = auth.uid() and public.is_account_active() and status = 'pending');

drop policy if exists applications_update on public.shopkeeper_applications;
create policy applications_update on public.shopkeeper_applications for update to authenticated
  using (
    (user_id = auth.uid() and status in ('pending','more_info_requested'))
    or public.has_permission('shops.approve'))
  with check (
    (user_id = auth.uid() and status in ('pending','more_info_requested'))
    or public.has_permission('shops.approve'));

drop policy if exists applications_delete on public.shopkeeper_applications;
create policy applications_delete on public.shopkeeper_applications for delete to authenticated
  using (public.is_super_admin());

-- Applicants must not flip their own application to `approved`.
create or replace function public.protect_application_status()
returns trigger language plpgsql as $$
begin
  if public.is_trusted_context() then return new; end if;
  if public.has_permission('shops.approve') then return new; end if;
  new.status := old.status;
  new.reviewed_by := old.reviewed_by;
  new.reviewed_at := old.reviewed_at;
  new.rejection_reason := old.rejection_reason;
  new.admin_notes := old.admin_notes;
  new.user_id := old.user_id;
  return new;
end; $$;
drop trigger if exists protect_application_status on public.shopkeeper_applications;
create trigger protect_application_status before update on public.shopkeeper_applications
  for each row execute function public.protect_application_status();

-- ===========================================================================
-- SHOPS — public sees active shops only; vendors see and edit their own.
-- Creation happens exclusively inside approve_shopkeeper_application().
-- ===========================================================================
drop policy if exists shops_select_public on public.shops;
create policy shops_select_public on public.shops for select to anon, authenticated
  using (status = 'active');

drop policy if exists shops_select_own on public.shops;
create policy shops_select_own on public.shops for select to authenticated
  using (owner_id = auth.uid() or public.has_permission('shops.read'));

drop policy if exists shops_insert on public.shops;
create policy shops_insert on public.shops for insert to authenticated
  with check (public.has_permission('shops.write'));

drop policy if exists shops_update on public.shops;
create policy shops_update on public.shops for update to authenticated
  using (owner_id = auth.uid() or public.has_permission('shops.write'))
  with check (owner_id = auth.uid() or public.has_permission('shops.write'));

drop policy if exists shops_delete on public.shops;
create policy shops_delete on public.shops for delete to authenticated
  using (public.is_super_admin());

-- ===========================================================================
-- CATEGORIES
-- ===========================================================================
drop policy if exists categories_select on public.categories;
create policy categories_select on public.categories for select to anon, authenticated
  using (status = 'active' or public.is_admin());

drop policy if exists categories_write on public.categories;
create policy categories_write on public.categories for all to authenticated
  using (public.has_permission('categories.write'))
  with check (public.has_permission('categories.write'));

-- ===========================================================================
-- PRODUCTS
-- Public  : active product in an active shop.
-- Vendor  : everything belonging to their own shop (drafts included).
-- Admin   : per-permission.
-- ===========================================================================
drop policy if exists products_select_public on public.products;
create policy products_select_public on public.products for select to anon, authenticated
  using (status = 'active' and public.shop_is_active(shop_id));

drop policy if exists products_select_owner on public.products;
create policy products_select_owner on public.products for select to authenticated
  using (public.owns_shop(shop_id) or public.has_permission('products.read'));

drop policy if exists products_insert on public.products;
create policy products_insert on public.products for insert to authenticated
  with check (
    (public.owns_shop(shop_id) and public.shop_is_active(shop_id) and public.is_account_active())
    or public.has_permission('products.write'));

drop policy if exists products_update on public.products;
create policy products_update on public.products for update to authenticated
  using (public.owns_shop(shop_id) or public.has_permission('products.write'))
  with check (public.owns_shop(shop_id) or public.has_permission('products.write'));

drop policy if exists products_delete on public.products;
create policy products_delete on public.products for delete to authenticated
  using (public.owns_shop(shop_id) or public.has_permission('products.write'));

-- ===========================================================================
-- PRODUCT IMAGES & VARIANTS — inherit their parent product's rules.
-- ===========================================================================
drop policy if exists product_images_select on public.product_images;
create policy product_images_select on public.product_images for select to anon, authenticated
  using (public.product_is_public(product_id) or public.owns_product(product_id)
         or public.has_permission('products.read'));

drop policy if exists product_images_write on public.product_images;
create policy product_images_write on public.product_images for all to authenticated
  using (public.owns_product(product_id) or public.has_permission('products.write'))
  with check (public.owns_product(product_id) or public.has_permission('products.write'));

drop policy if exists product_variants_select on public.product_variants;
create policy product_variants_select on public.product_variants for select to anon, authenticated
  using (public.product_is_public(product_id) or public.owns_product(product_id)
         or public.has_permission('products.read'));

drop policy if exists product_variants_write on public.product_variants;
create policy product_variants_write on public.product_variants for all to authenticated
  using (public.owns_product(product_id) or public.has_permission('products.write'))
  with check (public.owns_product(product_id) or public.has_permission('products.write'));

-- ===========================================================================
-- INVENTORY MOVEMENTS — vendor-private ledger, append-only.
-- ===========================================================================
drop policy if exists inventory_select on public.inventory_movements;
create policy inventory_select on public.inventory_movements for select to authenticated
  using (public.owns_shop(shop_id) or public.has_permission('products.read'));
-- Inserts happen only through adjust_inventory() / place_order().

-- ===========================================================================
-- ADDRESSES — strictly private to the owner.
-- ===========================================================================
drop policy if exists addresses_all on public.addresses;
create policy addresses_all on public.addresses for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ===========================================================================
-- CART & WISHLIST — strictly private to the owner.
-- ===========================================================================
drop policy if exists carts_all on public.carts;
create policy carts_all on public.carts for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists cart_items_all on public.cart_items;
create policy cart_items_all on public.cart_items for all to authenticated
  using (public.owns_cart(cart_id)) with check (public.owns_cart(cart_id));

drop policy if exists wishlists_all on public.wishlists;
create policy wishlists_all on public.wishlists for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists wishlist_items_all on public.wishlist_items;
create policy wishlist_items_all on public.wishlist_items for all to authenticated
  using (public.owns_wishlist(wishlist_id)) with check (public.owns_wishlist(wishlist_id));

-- ===========================================================================
-- COUPONS
-- Deliberately NOT publicly readable — enumerating every discount code is an
-- attack. Customers validate a code through validate_coupon() instead.
-- ===========================================================================
drop policy if exists coupons_select on public.coupons;
create policy coupons_select on public.coupons for select to authenticated
  using (public.owns_shop(shop_id) or public.is_admin());

drop policy if exists coupons_write on public.coupons;
create policy coupons_write on public.coupons for all to authenticated
  using (
    (shop_id is not null and public.owns_shop(shop_id))
    or public.has_permission('coupons.write'))
  with check (
    (shop_id is not null and public.owns_shop(shop_id))
    or public.has_permission('coupons.write'));

drop policy if exists coupon_redemptions_select on public.coupon_redemptions;
create policy coupon_redemptions_select on public.coupon_redemptions for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- Vendors must not tamper with the usage counter.
create or replace function public.protect_coupon_counters()
returns trigger language plpgsql as $$
begin
  if public.is_trusted_context() then return new; end if;
  if public.has_permission('coupons.write') then return new; end if;
  new.used_count := old.used_count;
  new.shop_id    := old.shop_id;
  return new;
end; $$;
drop trigger if exists protect_coupon_counters on public.coupons;
create trigger protect_coupon_counters before update on public.coupons
  for each row execute function public.protect_coupon_counters();

-- Vendor-created coupons are always scoped to that vendor's own shop.
create or replace function public.enforce_coupon_scope()
returns trigger language plpgsql as $$
begin
  new.code := upper(new.code);
  if public.is_trusted_context() then return new; end if;
  if public.has_permission('coupons.write') then return new; end if;
  new.shop_id := public.my_shop_id();
  if new.shop_id is null then
    raise exception 'Only shop owners or admins can create coupons' using errcode = '42501';
  end if;
  new.used_count := 0;
  return new;
end; $$;
drop trigger if exists enforce_coupon_scope on public.coupons;
create trigger enforce_coupon_scope before insert on public.coupons
  for each row execute function public.enforce_coupon_scope();

-- ===========================================================================
-- ORDERS
-- Customers read their own. Vendors deliberately get NO access to this table
-- (it holds cross-shop financials) — they use order_shops / order_items and
-- the get_vendor_order() RPC, which returns only fulfilment data.
-- Nobody may INSERT: orders exist only via place_order().
-- ===========================================================================
drop policy if exists orders_select on public.orders;
create policy orders_select on public.orders for select to authenticated
  using (user_id = auth.uid() or public.has_permission('orders.read'));

drop policy if exists orders_update on public.orders;
create policy orders_update on public.orders for update to authenticated
  using (public.has_permission('orders.write'))
  with check (public.has_permission('orders.write'));

-- ORDER_SHOPS — the vendor's slice of an order.
drop policy if exists order_shops_select on public.order_shops;
create policy order_shops_select on public.order_shops for select to authenticated
  using (public.owns_shop(shop_id) or public.owns_order(order_id)
         or public.has_permission('orders.read'));

drop policy if exists order_shops_update on public.order_shops;
create policy order_shops_update on public.order_shops for update to authenticated
  using (public.owns_shop(shop_id) or public.has_permission('orders.write'))
  with check (public.owns_shop(shop_id) or public.has_permission('orders.write'));

-- Money on a sub-order is immutable outside of the checkout RPC.
create or replace function public.protect_order_shop_amounts()
returns trigger language plpgsql as $$
begin
  if public.is_trusted_context() then return new; end if;
  new.subtotal     := old.subtotal;
  new.discount     := old.discount;
  new.delivery_fee := old.delivery_fee;
  new.total        := old.total;
  new.order_id     := old.order_id;
  new.shop_id      := old.shop_id;
  return new;
end; $$;
drop trigger if exists protect_order_shop_amounts on public.order_shops;
create trigger protect_order_shop_amounts before update on public.order_shops
  for each row execute function public.protect_order_shop_amounts();

-- ORDER_ITEMS — read-only snapshots.
drop policy if exists order_items_select on public.order_items;
create policy order_items_select on public.order_items for select to authenticated
  using (public.owns_order(order_id) or public.owns_shop(shop_id)
         or public.has_permission('orders.read'));

-- ORDER_EVENTS — the timeline.
drop policy if exists order_events_select on public.order_events;
create policy order_events_select on public.order_events for select to authenticated
  using (public.owns_order(order_id)
         or (order_shop_id is not null and exists (
              select 1 from public.order_shops os
              where os.id = order_events.order_shop_id and public.owns_shop(os.shop_id)))
         or public.has_permission('orders.read'));

-- PAYMENTS — customer + admin. Written by RPCs / server-side webhooks only.
drop policy if exists payments_select on public.payments;
create policy payments_select on public.payments for select to authenticated
  using (public.owns_order(order_id) or public.has_permission('orders.read'));

drop policy if exists payments_update on public.payments;
create policy payments_update on public.payments for update to authenticated
  using (public.has_permission('orders.write'))
  with check (public.has_permission('orders.write'));

-- ===========================================================================
-- REVIEWS
-- ===========================================================================
drop policy if exists reviews_select on public.reviews;
create policy reviews_select on public.reviews for select to anon, authenticated
  using (status = 'approved' or user_id = auth.uid()
         or public.owns_product(product_id) or public.has_permission('reviews.moderate'));

drop policy if exists reviews_insert on public.reviews;
create policy reviews_insert on public.reviews for insert to authenticated
  with check (user_id = auth.uid() and public.is_account_active());

drop policy if exists reviews_update on public.reviews;
create policy reviews_update on public.reviews for update to authenticated
  using (user_id = auth.uid() or public.owns_product(product_id)
         or public.has_permission('reviews.moderate'))
  with check (user_id = auth.uid() or public.owns_product(product_id)
         or public.has_permission('reviews.moderate'));

drop policy if exists reviews_delete on public.reviews;
create policy reviews_delete on public.reviews for delete to authenticated
  using (user_id = auth.uid() or public.has_permission('reviews.moderate'));

-- ===========================================================================
-- NOTIFICATIONS — private. Created by notify_user() (SECURITY DEFINER).
-- ===========================================================================
drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications for select to authenticated
  using (user_id = auth.uid());

drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists notifications_delete on public.notifications;
create policy notifications_delete on public.notifications for delete to authenticated
  using (user_id = auth.uid());

-- Users may only flip `read`; nobody can rewrite a notification's contents.
create or replace function public.protect_notification_columns()
returns trigger language plpgsql as $$
begin
  new.user_id := old.user_id;
  new.title   := old.title;
  new.message := old.message;
  new.type    := old.type;
  new.link    := old.link;
  new.data    := old.data;
  if new.read and not old.read then new.read_at := now(); end if;
  return new;
end; $$;
drop trigger if exists protect_notification_columns on public.notifications;
create trigger protect_notification_columns before update on public.notifications
  for each row execute function public.protect_notification_columns();

-- ===========================================================================
-- BANNERS
-- ===========================================================================
drop policy if exists banners_select on public.banners;
create policy banners_select on public.banners for select to anon, authenticated
  using (
    (status = 'active'
     and (starts_at is null or starts_at <= now())
     and (expires_at is null or expires_at > now()))
    or public.is_admin());

drop policy if exists banners_write on public.banners;
create policy banners_write on public.banners for all to authenticated
  using (public.has_permission('banners.write'))
  with check (public.has_permission('banners.write'));

-- ===========================================================================
-- REPORTS
-- ===========================================================================
drop policy if exists reports_select on public.reports;
create policy reports_select on public.reports for select to authenticated
  using (reporter_id = auth.uid() or public.has_permission('reports.read'));

drop policy if exists reports_insert on public.reports;
create policy reports_insert on public.reports for insert to authenticated
  with check (reporter_id = auth.uid() and public.is_account_active() and status = 'open');

drop policy if exists reports_update on public.reports;
create policy reports_update on public.reports for update to authenticated
  using (public.has_permission('reports.write'))
  with check (public.has_permission('reports.write'));

-- ===========================================================================
-- AUDIT LOGS — readable by permission, append-only via log_audit().
-- ===========================================================================
drop policy if exists audit_logs_select on public.audit_logs;
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (public.has_permission('audit_logs.read'));

-- ===========================================================================
-- SETTINGS — public keys are world-readable; the rest is admin-only.
-- ===========================================================================
drop policy if exists settings_select on public.settings;
create policy settings_select on public.settings for select to anon, authenticated
  using (is_public or public.is_admin());

drop policy if exists settings_write on public.settings;
create policy settings_write on public.settings for all to authenticated
  using (public.has_permission('settings.write'))
  with check (public.has_permission('settings.write'));

-- ---------------------------------------------------------------------------
-- Least-privilege table grants. RLS filters rows; these filter verbs.
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;

grant select on public.shops, public.categories, public.products, public.product_images,
  public.product_variants, public.reviews, public.banners, public.settings
  to anon, authenticated;

grant select, insert, update, delete on
  public.addresses, public.carts, public.cart_items, public.wishlists,
  public.wishlist_items, public.reviews, public.notifications
  to authenticated;

grant select, insert, update on public.shopkeeper_applications to authenticated;
grant select, insert on public.reports to authenticated;
grant select, update on public.profiles to authenticated;
grant select on public.orders, public.order_items, public.order_events,
  public.payments, public.coupon_redemptions, public.audit_logs,
  public.inventory_movements, public.admin_permissions
  to authenticated;
grant select, update on public.order_shops to authenticated;
grant select, insert, update, delete on public.coupons to authenticated;

-- Admin-only surfaces still need the verb granted; RLS decides the rows.
grant insert, update, delete on public.categories, public.banners, public.shops,
  public.products, public.product_images, public.product_variants, public.settings,
  public.admin_permissions, public.profiles, public.orders, public.payments,
  public.reports, public.shopkeeper_applications
  to authenticated;

grant usage on all sequences in schema public to authenticated;
