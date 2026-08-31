-- ============================================================================
-- Bazario — 0007 · Functions & triggers
-- ============================================================================
-- Every SECURITY DEFINER function pins `search_path = ''` and fully qualifies
-- identifiers. That is what makes them safe to call from RLS policies.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Generic: updated_at
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'profiles','shopkeeper_applications','shops','categories','products',
    'product_variants','carts','cart_items','addresses','coupons','orders',
    'order_shops','payments','reviews','banners'
  ] loop
    execute format(
      'drop trigger if exists set_updated_at on public.%I;
       create trigger set_updated_at before update on public.%I
       for each row execute function public.set_updated_at();', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Authorization helpers. Used by RLS policies, so they must bypass RLS
-- themselves (SECURITY DEFINER) or policy evaluation would recurse forever.
-- ---------------------------------------------------------------------------
create or replace function public.auth_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = auth.uid();
$$;

create or replace function public.is_account_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.status = 'active' from public.profiles p where p.id = auth.uid()),
    false);
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.role = 'super_admin' and p.status = 'active'
       from public.profiles p where p.id = auth.uid()),
    false);
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.role in ('admin','super_admin') and p.status = 'active'
       from public.profiles p where p.id = auth.uid()),
    false);
$$;

-- Super admins hold every permission implicitly; plain admins only what has
-- been granted to them in admin_permissions.
create or replace function public.has_permission(p_permission public.admin_permission)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when public.is_super_admin() then true
    when public.auth_role() = 'admin' and public.is_account_active() then exists (
      select 1 from public.admin_permissions ap
      where ap.user_id = auth.uid() and ap.permission = p_permission
    )
    else false
  end;
$$;

create or replace function public.my_shop_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.id from public.shops s where s.owner_id = auth.uid() limit 1;
$$;

create or replace function public.owns_shop(p_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.shops s
    where s.id = p_shop_id and s.owner_id = auth.uid()
  );
$$;

create or replace function public.owns_product(p_product_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.products pr
    join public.shops s on s.id = pr.shop_id
    where pr.id = p_product_id and s.owner_id = auth.uid()
  );
$$;

-- A product is publicly visible only when it is active AND its shop is active.
create or replace function public.product_is_public(p_product_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.products pr
    join public.shops s on s.id = pr.shop_id
    where pr.id = p_product_id
      and pr.status = 'active'
      and s.status = 'active'
  );
$$;

grant execute on function public.auth_role, public.is_account_active, public.is_super_admin,
  public.is_admin, public.has_permission(public.admin_permission), public.my_shop_id,
  public.owns_shop(uuid), public.owns_product(uuid), public.product_is_public(uuid)
  to authenticated, anon;

-- ---------------------------------------------------------------------------
-- Slug helper
-- ---------------------------------------------------------------------------
create or replace function public.slugify(p_text text)
returns text
language sql
stable
as $$
  select trim(both '-' from
    regexp_replace(
      regexp_replace(lower(extensions.unaccent(coalesce(p_text, ''))), '[^a-z0-9]+', '-', 'g'),
      '-{2,}', '-', 'g'));
$$;

-- ---------------------------------------------------------------------------
-- New auth user -> profile (+ cart + wishlist).
-- The role is ALWAYS 'customer' here. Client-supplied metadata can never set
-- a privileged role; elevation only happens through the approval RPCs below.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cart_id uuid;
begin
  insert into public.profiles (id, email, full_name, avatar_url, role, status)
  values (
    new.id,
    new.email,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name',
                         new.raw_user_meta_data ->> 'name', '')), ''),
    new.raw_user_meta_data ->> 'avatar_url',
    'customer',
    'active'
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = coalesce(profiles.full_name, excluded.full_name);

  insert into public.carts (user_id) values (new.id)
    on conflict (user_id) do nothing returning id into v_cart_id;
  insert into public.wishlists (user_id) values (new.id)
    on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep the profile email in sync with auth.users.
create or replace function public.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is distinct from old.email then
    update public.profiles set email = new.email where id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_change on auth.users;
create trigger on_auth_user_email_change
  after update of email on auth.users
  for each row execute function public.handle_user_email_change();

-- ---------------------------------------------------------------------------
-- TRUSTED CONTEXT
-- The column-freeze guards below exist to stop a browser client (which always
-- reaches Postgres as `anon` or `authenticated` via PostgREST) from writing a
-- privileged column. They must NOT block:
--   * the service-role key / SQL editor / migrations (role `service_role`,
--     `postgres`), which are server-only by definition, or
--   * this project's own SECURITY DEFINER RPCs, whose bodies run as the
--     function owner.
-- Every guard is therefore SECURITY INVOKER, so `current_user` inside it is
-- the role that actually issued the statement.
-- ---------------------------------------------------------------------------
create or replace function public.is_trusted_context()
returns boolean language sql stable as $$
  select current_user not in ('authenticated', 'anon');
$$;

-- ---------------------------------------------------------------------------
-- PRIVILEGE ESCALATION GUARD
-- The profiles UPDATE policy already restricts rows, but a user could still
-- try `update profiles set role='admin' where id = auth.uid()`. This trigger
-- silently reverts any privileged column a non-super-admin tries to change.
-- ---------------------------------------------------------------------------
create or replace function public.protect_profile_privileges()
returns trigger
language plpgsql
as $$
begin
  if public.is_trusted_context() then return new; end if;
  if public.is_super_admin() then
    return new;
  end if;

  -- Admins with users.write may suspend/activate accounts but not grant roles.
  if public.has_permission('users.write') then
    new.role := old.role;
    return new;
  end if;

  new.role   := old.role;
  new.status := old.status;
  new.suspended_reason := old.suspended_reason;
  return new;
end;
$$;

drop trigger if exists protect_profile_privileges on public.profiles;
create trigger protect_profile_privileges
  before update on public.profiles
  for each row execute function public.protect_profile_privileges();

-- Nobody may reassign a shop to another owner or self-approve a shop.
create or replace function public.protect_shop_privileges()
returns trigger
language plpgsql
as $$
begin
  if public.is_trusted_context() then return new; end if;
  if public.has_permission('shops.approve') then
    return new;
  end if;
  new.owner_id     := old.owner_id;
  new.status       := old.status;
  new.approved_at  := old.approved_at;
  new.approved_by  := old.approved_by;
  new.commission_rate := old.commission_rate;
  new.rating_average  := old.rating_average;
  new.rating_count    := old.rating_count;
  new.total_sales     := old.total_sales;
  new.product_count   := old.product_count;
  return new;
end;
$$;

drop trigger if exists protect_shop_privileges on public.shops;
create trigger protect_shop_privileges
  before update on public.shops
  for each row execute function public.protect_shop_privileges();

-- A vendor must not be able to move a product into another vendor's shop, nor
-- to self-approve a product when moderation is switched on.
create or replace function public.protect_product_columns()
returns trigger
language plpgsql
as $$
declare
  v_moderation boolean;
begin
  if public.is_trusted_context() then return new; end if;
  if public.has_permission('products.moderate') then
    return new;
  end if;

  new.shop_id        := old.shop_id;
  new.rating_average := old.rating_average;
  new.rating_count   := old.rating_count;
  new.sold_count     := old.sold_count;

  select coalesce((value ->> 'product_approval_required')::boolean, false)
    into v_moderation from public.settings where key = 'moderation';

  if v_moderation then
    -- Vendors may move between draft and pending_review/archived only.
    if new.status = 'active' and old.status <> 'active' then
      new.status := 'pending_review';
    end if;
    if new.status = 'rejected' then
      new.status := old.status;
    end if;
    -- Any content edit on a live product sends it back for review.
    if old.status = 'active' and (
         new.name is distinct from old.name
      or new.description is distinct from old.description
      or new.price is distinct from old.price) then
      new.status := 'pending_review';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists protect_product_columns on public.products;
create trigger protect_product_columns
  before update on public.products
  for each row execute function public.protect_product_columns();

create or replace function public.default_product_status()
returns trigger
language plpgsql
as $$
declare v_moderation boolean;
begin
  if public.is_trusted_context() then return new; end if;
  select coalesce((value ->> 'product_approval_required')::boolean, false)
    into v_moderation from public.settings where key = 'moderation';

  if v_moderation and new.status = 'active' and not public.has_permission('products.moderate') then
    new.status := 'pending_review';
  end if;

  if new.status = 'active' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists default_product_status on public.products;
create trigger default_product_status
  before insert on public.products
  for each row execute function public.default_product_status();

create or replace function public.stamp_published_at()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'active' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists stamp_published_at on public.products;
create trigger stamp_published_at
  before update on public.products
  for each row execute function public.stamp_published_at();

-- ---------------------------------------------------------------------------
-- Category tree materialisation
-- ---------------------------------------------------------------------------
create or replace function public.set_category_path()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_parent_path  text;
  v_parent_depth smallint;
begin
  if new.parent_id is null then
    new.path  := new.id::text;
    new.depth := 0;
  else
    select c.path, c.depth into v_parent_path, v_parent_depth
      from public.categories c where c.id = new.parent_id;
    if v_parent_path is null then
      raise exception 'Parent category % not found', new.parent_id;
    end if;
    if v_parent_depth >= 3 then
      raise exception 'Category nesting is limited to 4 levels';
    end if;
    if position(new.id::text in v_parent_path) > 0 then
      raise exception 'Circular category reference';
    end if;
    new.path  := v_parent_path || '/' || new.id::text;
    new.depth := v_parent_depth + 1;
  end if;
  return new;
end;
$$;

drop trigger if exists set_category_path on public.categories;
create trigger set_category_path
  before insert or update of parent_id on public.categories
  for each row execute function public.set_category_path();

-- ---------------------------------------------------------------------------
-- Single default address per user
-- ---------------------------------------------------------------------------
create or replace function public.enforce_single_default_address()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_default then
    update public.addresses
       set is_default = false
     where user_id = new.user_id and id <> new.id and is_default;
  elsif not exists (
      select 1 from public.addresses
      where user_id = new.user_id and id <> new.id and is_default) then
    new.is_default := true;   -- first address is always the default
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_single_default_address on public.addresses;
create trigger enforce_single_default_address
  before insert or update on public.addresses
  for each row execute function public.enforce_single_default_address();

-- ---------------------------------------------------------------------------
-- Denormalised counters
-- ---------------------------------------------------------------------------
create or replace function public.refresh_shop_product_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_shop uuid := coalesce(new.shop_id, old.shop_id);
begin
  update public.shops s
     set product_count = (
       select count(*) from public.products p
       where p.shop_id = v_shop and p.status = 'active')
   where s.id = v_shop;
  return coalesce(new, old);
end;
$$;

drop trigger if exists refresh_shop_product_count on public.products;
create trigger refresh_shop_product_count
  after insert or delete or update of status, shop_id on public.products
  for each row execute function public.refresh_shop_product_count();

create or replace function public.refresh_review_aggregates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product uuid := coalesce(new.product_id, old.product_id);
  v_shop    uuid := coalesce(new.shop_id, old.shop_id);
begin
  update public.products p
     set rating_average = coalesce((
           select round(avg(r.rating)::numeric, 2) from public.reviews r
           where r.product_id = v_product and r.status = 'approved'), 0),
         rating_count = (
           select count(*) from public.reviews r
           where r.product_id = v_product and r.status = 'approved')
   where p.id = v_product;

  update public.shops s
     set rating_average = coalesce((
           select round(avg(r.rating)::numeric, 2) from public.reviews r
           where r.shop_id = v_shop and r.status = 'approved'), 0),
         rating_count = (
           select count(*) from public.reviews r
           where r.shop_id = v_shop and r.status = 'approved')
   where s.id = v_shop;

  return coalesce(new, old);
end;
$$;

drop trigger if exists refresh_review_aggregates on public.reviews;
create trigger refresh_review_aggregates
  after insert or update or delete on public.reviews
  for each row execute function public.refresh_review_aggregates();

-- Products with variants derive their stock from the sum of variant stock.
create or replace function public.sync_variant_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_product uuid := coalesce(new.product_id, old.product_id);
begin
  update public.products p
     set stock_quantity = coalesce((
           select sum(v.stock_quantity) from public.product_variants v
           where v.product_id = v_product and v.is_active), 0),
         has_variants = exists (
           select 1 from public.product_variants v where v.product_id = v_product)
   where p.id = v_product;
  return coalesce(new, old);
end;
$$;

drop trigger if exists sync_variant_stock on public.product_variants;
create trigger sync_variant_stock
  after insert or update of stock_quantity, is_active or delete on public.product_variants
  for each row execute function public.sync_variant_stock();

-- ---------------------------------------------------------------------------
-- Review eligibility: verified purchase only, and only after delivery.
-- ---------------------------------------------------------------------------
create or replace function public.enforce_review_eligibility()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ok boolean;
  v_needs_approval boolean;
begin
  select exists (
    select 1
    from public.order_items oi
    join public.orders o     on o.id = oi.order_id
    join public.order_shops os on os.id = oi.order_shop_id
    where oi.product_id = new.product_id
      and o.user_id = new.user_id
      and os.status = 'delivered'
  ) into v_ok;

  if not v_ok and not public.is_admin() then
    raise exception 'You can only review products from an order that has been delivered.'
      using errcode = 'check_violation';
  end if;

  new.verified_purchase := v_ok;
  new.shop_id := (select shop_id from public.products where id = new.product_id);

  select coalesce((value ->> 'review_approval_required')::boolean, false)
    into v_needs_approval from public.settings where key = 'moderation';
  if v_needs_approval and not public.is_admin() then
    new.status := 'pending';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_review_eligibility on public.reviews;
create trigger enforce_review_eligibility
  before insert on public.reviews
  for each row execute function public.enforce_review_eligibility();

-- A reviewer may edit their own text/rating but never the moderation state.
create or replace function public.protect_review_columns()
returns trigger
language plpgsql
as $$
begin
  if public.is_trusted_context() then return new; end if;
  if public.has_permission('reviews.moderate') then
    return new;
  end if;
  if public.owns_product(old.product_id) then
    -- Vendors may only add a public reply.
    new.rating  := old.rating;
    new.title   := old.title;
    new.content := old.content;
    new.status  := old.status;
    new.user_id := old.user_id;
    if new.vendor_reply is distinct from old.vendor_reply then
      new.vendor_replied_at := now();
    end if;
    return new;
  end if;
  new.status := old.status;
  new.verified_purchase := old.verified_purchase;
  new.vendor_reply := old.vendor_reply;
  new.product_id := old.product_id;
  new.user_id := old.user_id;
  return new;
end;
$$;

drop trigger if exists protect_review_columns on public.reviews;
create trigger protect_review_columns
  before update on public.reviews
  for each row execute function public.protect_review_columns();

-- ---------------------------------------------------------------------------
-- Audit + notification helpers
-- ---------------------------------------------------------------------------
create or replace function public.log_audit(
  p_action text,
  p_entity_type text,
  p_entity_id text default null,
  p_old_data jsonb default null,
  p_new_data jsonb default null,
  p_ip text default null,
  p_user_agent text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_logs (actor_id, actor_email, action, entity_type, entity_id,
                                 old_data, new_data, ip_address, user_agent)
  values (
    auth.uid(),
    (select email from public.profiles where id = auth.uid()),
    p_action, p_entity_type, p_entity_id, p_old_data, p_new_data,
    nullif(p_ip, '')::inet, p_user_agent);
end;
$$;

grant execute on function public.log_audit(text, text, text, jsonb, jsonb, text, text) to authenticated;

create or replace function public.notify_user(
  p_user_id uuid,
  p_title text,
  p_message text,
  p_type public.notification_type default 'system',
  p_link text default null,
  p_data jsonb default '{}'::jsonb
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  insert into public.notifications (user_id, title, message, type, link, data)
  values (p_user_id, p_title, p_message, p_type, p_link, p_data)
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Cart / wishlist bootstrap for accounts created before this migration.
-- ---------------------------------------------------------------------------
create or replace function public.get_or_create_cart()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  select id into v_id from public.carts where user_id = auth.uid();
  if v_id is null then
    insert into public.carts (user_id) values (auth.uid())
      on conflict (user_id) do update set updated_at = now()
      returning id into v_id;
  end if;
  return v_id;
end;
$$;

create or replace function public.get_or_create_wishlist()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  select id into v_id from public.wishlists where user_id = auth.uid();
  if v_id is null then
    insert into public.wishlists (user_id) values (auth.uid())
      on conflict (user_id) do update set created_at = wishlists.created_at
      returning id into v_id;
  end if;
  return v_id;
end;
$$;

grant execute on function public.get_or_create_cart, public.get_or_create_wishlist to authenticated;
