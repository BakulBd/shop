-- ============================================================================
-- Bazario — 0005 · Platform: reviews, notifications, banners, reports,
--                  audit logs, settings
-- ============================================================================

-- ---------------------------------------------------------------------------
-- reviews — only buyers of a *delivered* order item may review (enforced by
-- RLS + a BEFORE INSERT trigger in 0006).
-- ---------------------------------------------------------------------------
create table if not exists public.reviews (
  id            uuid primary key default gen_random_uuid(),
  product_id    uuid not null references public.products (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  order_item_id uuid references public.order_items (id) on delete set null,
  shop_id       uuid not null references public.shops (id) on delete cascade,
  rating        smallint not null check (rating between 1 and 5),
  title         text,
  content       text,
  images        text[] not null default '{}',
  status        public.review_status not null default 'approved',
  verified_purchase boolean not null default false,
  vendor_reply  text,
  vendor_replied_at timestamptz,
  moderated_by  uuid references public.profiles (id) on delete set null,
  moderation_note text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint reviews_title_len   check (title is null or char_length(title) <= 120),
  constraint reviews_content_len check (content is null or char_length(content) <= 4000)
);

-- One review per purchased line item; one per product when not tied to an order.
create unique index if not exists reviews_one_per_order_item
  on public.reviews (order_item_id) where order_item_id is not null;
create unique index if not exists reviews_one_per_user_product
  on public.reviews (user_id, product_id);

-- ---------------------------------------------------------------------------
-- notifications
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  title      text not null,
  message    text not null,
  type       public.notification_type not null default 'system',
  link       text,
  read       boolean not null default false,
  read_at    timestamptz,
  data       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- banners — homepage merchandising slots.
-- ---------------------------------------------------------------------------
create table if not exists public.banners (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  subtitle    text,
  image_url   text,
  image_path  text,
  link        text,
  cta_label   text,
  placement   text not null default 'home_hero',
  sort_order  integer not null default 0,
  status      public.content_status not null default 'active',
  starts_at   timestamptz,
  expires_at  timestamptz,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- reports — user-submitted abuse reports against products, shops or reviews.
-- ---------------------------------------------------------------------------
create table if not exists public.reports (
  id           uuid primary key default gen_random_uuid(),
  reporter_id  uuid references public.profiles (id) on delete set null,
  target_type  text not null check (target_type in ('product', 'shop', 'review', 'user', 'order')),
  target_id    uuid not null,
  reason       text not null,
  description  text,
  status       public.report_status not null default 'open',
  reviewed_by  uuid references public.profiles (id) on delete set null,
  reviewed_at  timestamptz,
  resolution_note text,
  created_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- audit_logs — append-only. Written via log_audit(); never updated or deleted.
-- Never store credentials or tokens here.
-- ---------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id          bigint generated always as identity primary key,
  actor_id    uuid references public.profiles (id) on delete set null,
  actor_email text,
  action      text not null,
  entity_type text not null,
  entity_id   text,
  old_data    jsonb,
  new_data    jsonb,
  ip_address  inet,
  user_agent  text,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- settings — a single-row-per-key store for platform configuration so nothing
-- business-related is hard-coded in the app.
-- ---------------------------------------------------------------------------
create table if not exists public.settings (
  key         text primary key,
  value       jsonb not null,
  description text,
  is_public   boolean not null default false,
  updated_by  uuid references public.profiles (id) on delete set null,
  updated_at  timestamptz not null default now()
);

insert into public.settings (key, value, description, is_public) values
  ('site',      jsonb_build_object(
                  'name', 'Bazario',
                  'tagline', 'A marketplace for every maker',
                  'contact_email', 'support@example.com',
                  'contact_phone', '+880 1000 000000',
                  'logo_url', null),
                'Public site identity', true),
  ('currency',  jsonb_build_object('code','BDT','symbol','৳','locale','en-BD','position','prefix','decimals',0),
                'Display currency configuration', true),
  ('delivery',  jsonb_build_object('flat_fee',60,'free_over',2000,'per_shop_fee',40,'estimated_days',3),
                'Delivery fee rules applied at checkout', true),
  ('tax',       jsonb_build_object('enabled',false,'rate',0,'inclusive',true),
                'Tax configuration', true),
  ('orders',    jsonb_build_object('cancel_window_statuses', jsonb_build_array('pending','confirmed'),'max_items_per_order',50,'min_order_amount',0),
                'Order lifecycle rules', true),
  ('registration', jsonb_build_object('customer_open',true,'vendor_open',true,'require_email_verification',true),
                'Signup toggles', true),
  ('moderation', jsonb_build_object('product_approval_required',false,'review_approval_required',false,'vendor_approval_required',true),
                'Moderation toggles', true),
  ('features',  jsonb_build_object('wishlist',true,'reviews',true,'coupons',true,'vendor_coupons',true,'dark_mode',true),
                'Feature toggles', true),
  ('maintenance', jsonb_build_object('enabled',false,'message','We are performing scheduled maintenance. Back shortly.'),
                'Maintenance mode', true)
on conflict (key) do nothing;
