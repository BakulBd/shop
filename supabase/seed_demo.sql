-- ============================================================================
-- Bazario — DEMO SEED · ⚠ DEVELOPMENT ONLY ⚠
-- ============================================================================
-- Creates demo auth users with a well-known password. NEVER run this against
-- a production project. Run supabase/seed.sql first (categories + banners).
--
--   Password: value of the `bazario.demo_password` setting, else Password123!
--   (`npm run db:migrate -- --demo` generates a random one and prints it once.)
--
--   admin@bazario.test      super admin
--   moderator@bazario.test  admin (limited permissions)
--   vendor1@bazario.test    vendor — Lumen Audio
--   vendor2@bazario.test    vendor — Thread & Grain
--   vendor3@bazario.test    vendor — Verde Home
--   customer@bazario.test   customer
-- ============================================================================

do $$
begin
  if current_setting('bazario.allow_demo_seed', true) is distinct from 'yes'
     and current_database() not in ('postgres', 'bazario_test') then
    raise notice 'Demo seed running on database %', current_database();
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Demo auth users (mirrors what Supabase Auth writes on signup)
-- ---------------------------------------------------------------------------
-- GoTrue scans several token columns into non-nullable Go strings, so they must
-- be '' rather than NULL. A row with NULLs here authenticates fine at the SQL
-- level but makes every sign-in fail with "Database error querying schema".
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new,
  phone_change, phone_change_token, reauthentication_token)
values
  ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
   'admin@bazario.test', extensions.crypt(coalesce(current_setting('bazario.demo_password', true), 'Password123!'), extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Platform Owner"}', now(), now(), '', '', '', '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated',
   'moderator@bazario.test', extensions.crypt(coalesce(current_setting('bazario.demo_password', true), 'Password123!'), extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Nadia Rahman"}', now(), now(), '', '', '', '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', 'b0000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
   'vendor1@bazario.test', extensions.crypt(coalesce(current_setting('bazario.demo_password', true), 'Password123!'), extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Imran Hossain"}', now(), now(), '', '', '', '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', 'b0000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated',
   'vendor2@bazario.test', extensions.crypt(coalesce(current_setting('bazario.demo_password', true), 'Password123!'), extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Sadia Karim"}', now(), now(), '', '', '', '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', 'b0000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated',
   'vendor3@bazario.test', extensions.crypt(coalesce(current_setting('bazario.demo_password', true), 'Password123!'), extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Tanvir Alam"}', now(), now(), '', '', '', '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', 'c0000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
   'customer@bazario.test', extensions.crypt(coalesce(current_setting('bazario.demo_password', true), 'Password123!'), extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Ayesha Siddiqua"}', now(), now(), '', '', '', '', '', '', '')
-- Re-seeding resets the password. `do nothing` here meant that re-running with
-- a known DEMO_PASSWORD silently kept the old one while printing the new one —
-- the runner told you a password that did not work.
on conflict (id) do update set
  encrypted_password = excluded.encrypted_password,
  email_confirmed_at = excluded.email_confirmed_at,
  updated_at         = now();

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select u.id, u.id, u.id::text,
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
       'email', now(), now(), now()
  from auth.users u
 where u.email like '%@bazario.test'
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Roles & permissions
-- ---------------------------------------------------------------------------
update public.profiles set role = 'super_admin' where id = 'a0000000-0000-4000-8000-000000000001';
update public.profiles set role = 'admin'       where id = 'a0000000-0000-4000-8000-000000000002';
update public.profiles set role = 'vendor'      where id::text like 'b0000000%';

insert into public.admin_permissions (user_id, permission)
select 'a0000000-0000-4000-8000-000000000002', p
  from unnest(array[
    'users.read','shops.read','shops.approve','products.read','products.moderate',
    'orders.read','categories.write','reviews.moderate','reports.read','reports.write',
    'analytics.read'
  ]::public.admin_permission[]) p
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Shops
-- ---------------------------------------------------------------------------
insert into public.shops (id, owner_id, name, slug, description, logo_url, banner_url,
                          email, phone, address, city, status, approved_at) values
  ('d0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001',
   'Lumen Audio', 'lumen-audio',
   'Hand-tuned headphones, speakers and studio gear for people who listen closely.',
   'https://picsum.photos/seed/lumen-logo/256/256', 'https://picsum.photos/seed/lumen-banner/1600/400',
   'hello@lumenaudio.test', '+880 1711 000001', '12 Gulshan Avenue', 'Dhaka', 'active', now()),
  ('d0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002',
   'Thread & Grain', 'thread-and-grain',
   'Slow fashion in natural fibres. Cut, sewn and finished by a team of eleven.',
   'https://picsum.photos/seed/thread-logo/256/256', 'https://picsum.photos/seed/thread-banner/1600/400',
   'studio@threadandgrain.test', '+880 1711 000002', '5 Dhanmondi 27', 'Dhaka', 'active', now()),
  ('d0000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000003',
   'Verde Home', 'verde-home',
   'Quiet, functional objects for the home — ceramics, linen and light.',
   'https://picsum.photos/seed/verde-logo/256/256', 'https://picsum.photos/seed/verde-banner/1600/400',
   'care@verdehome.test', '+880 1711 000003', '88 Agrabad C/A', 'Chattogram', 'active', now())
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Products
-- ---------------------------------------------------------------------------
insert into public.products (
  id, shop_id, category_id, name, slug, short_description, description, sku,
  price, compare_at_price, cost_price, stock_quantity, low_stock_threshold,
  status, featured, tags, attributes, published_at) values

  ('e0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000003',
   'Aurora Over-Ear Headphones', 'aurora-over-ear-headphones',
   'Closed-back studio headphones with a 40mm beryllium-coated driver.',
   E'Aurora is built for long sessions. The memory-foam earcups seal without clamping, the cable detaches from either side, and the 40mm beryllium-coated driver keeps the low end tight instead of loose.\n\nIncludes a hard case, a 1.5m and a 3m cable, and a 6.35mm adapter.',
   'LUM-AUR-001', 12500, 15900, 7200, 42, 5, 'active', true,
   array['headphones','studio','over-ear'],
   '{"Driver":"40mm beryllium-coated","Impedance":"32 Ohm","Weight":"286 g","Warranty":"2 years"}', now()),

  ('e0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000003',
   'Ember Bookshelf Speakers (Pair)', 'ember-bookshelf-speakers',
   'Two-way passive bookshelf speakers in solid ash.',
   E'A pair of two-way passive speakers with a 5.25" woven driver and a silk-dome tweeter, housed in solid ash. Voiced to sit close to a wall without booming.',
   'LUM-EMB-002', 32000, null, 19800, 12, 3, 'active', true,
   array['speakers','hi-fi','ash'],
   '{"Type":"Passive 2-way","Driver":"5.25 inch","Finish":"Solid ash","Warranty":"3 years"}', now()),

  ('e0000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000004',
   'Pulse Wireless Earbuds', 'pulse-wireless-earbuds',
   'Compact ANC earbuds with 28 hours of total playback.',
   'Hybrid active noise cancelling, four microphones for calls, and a case that tops up three extra charges. IPX5 rated.',
   'LUM-PLS-003', 4900, 6500, 2600, 118, 15, 'active', false,
   array['earbuds','anc','wireless'],
   '{"Battery":"7h + 21h case","ANC":"Hybrid","Rating":"IPX5"}', now()),

  ('e0000000-0000-4000-8000-000000000004', 'd0000000-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000003',
   'Cadence Desk Microphone', 'cadence-desk-microphone',
   'Cardioid USB-C condenser with a zero-latency monitor out.',
   'A cardioid condenser that plugs in over USB-C, with a headphone monitor jack, a physical mute, and a stand that will not creak.',
   'LUM-CAD-004', 8900, 9900, 5100, 3, 5, 'active', false,
   array['microphone','usb-c','podcast'],
   '{"Pattern":"Cardioid","Connection":"USB-C","Sample rate":"24-bit / 96 kHz"}', now()),

  ('e0000000-0000-4000-8000-000000000005', 'd0000000-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000005',
   'Everyday Oxford Shirt', 'everyday-oxford-shirt',
   'Garment-washed cotton oxford with a soft collar.',
   E'Woven from long-staple cotton and washed before it is cut, so it arrives already broken in. Mother-of-pearl buttons, a two-piece collar and a straight hem you can wear out.',
   'TAG-OXF-101', 3200, 4200, 1650, 64, 10, 'active', true,
   array['shirt','cotton','oxford'],
   '{"Fabric":"100% cotton oxford","Fit":"Regular","Care":"Machine wash cold"}', now()),

  ('e0000000-0000-4000-8000-000000000006', 'd0000000-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000006',
   'Linen Wrap Dress', 'linen-wrap-dress',
   'Mid-weight European linen, fully adjustable wrap.',
   'Cut from mid-weight European linen with a generous wrap and in-seam pockets. Softens with every wash.',
   'TAG-LWD-102', 5800, 7400, 3100, 28, 6, 'active', true,
   array['dress','linen','summer'],
   '{"Fabric":"100% European linen","Pockets":"Yes","Care":"Machine wash cold"}', now()),

  ('e0000000-0000-4000-8000-000000000007', 'd0000000-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000008',
   'Canvas Weekender Bag', 'canvas-weekender-bag',
   '18oz waxed canvas with bridle leather handles.',
   'Waxed 18oz canvas over a cotton twill lining, with bridle leather handles that darken as they age. Fits a two-night trip.',
   'TAG-CWB-103', 7900, null, 4400, 19, 4, 'active', false,
   array['bag','canvas','travel'],
   '{"Material":"18oz waxed canvas","Capacity":"38 L","Hardware":"Solid brass"}', now()),

  ('e0000000-0000-4000-8000-000000000008', 'd0000000-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000007',
   'Suede Derby Shoes', 'suede-derby-shoes',
   'Goodyear-welted derbies on a natural crepe sole.',
   'Water-resistant suede uppers, Goodyear welted so they can be resoled, on a natural crepe sole with real grip.',
   'TAG-SDS-104', 9800, 12500, 5900, 0, 4, 'active', false,
   array['shoes','suede','derby'],
   '{"Construction":"Goodyear welt","Sole":"Natural crepe","Upper":"Water-resistant suede"}', now()),

  ('e0000000-0000-4000-8000-000000000009', 'd0000000-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000009',
   'Stoneware Dinner Set (4)', 'stoneware-dinner-set',
   'Reactive-glaze stoneware, four place settings.',
   E'Sixteen pieces of high-fired stoneware in a reactive glaze, so no two plates land quite the same. Dishwasher and microwave safe.',
   'VRD-SDS-201', 8400, 10500, 4600, 24, 5, 'active', true,
   array['ceramics','tableware','stoneware'],
   '{"Pieces":"16","Material":"High-fired stoneware","Dishwasher safe":"Yes"}', now()),

  ('e0000000-0000-4000-8000-000000000010', 'd0000000-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000011',
   'Ceramic Table Lamp', 'ceramic-table-lamp',
   'Thrown ceramic base with a linen drum shade.',
   'A hand-thrown ceramic base under an unbleached linen shade. Inline dimmer on a fabric-braided cord.',
   'VRD-CTL-202', 6200, null, 3300, 31, 5, 'active', false,
   array['lamp','ceramic','lighting'],
   '{"Height":"46 cm","Shade":"Unbleached linen","Bulb":"E27, max 40W"}', now()),

  ('e0000000-0000-4000-8000-000000000011', 'd0000000-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000011',
   'Washed Linen Bedding Set', 'washed-linen-bedding-set',
   'Stonewashed French linen in five colours.',
   'Stonewashed French linen that breathes in summer and holds warmth in winter. Duvet cover plus two pillowcases.',
   'VRD-WLB-203', 14500, 18000, 8700, 16, 4, 'active', true,
   array['bedding','linen','bedroom'],
   '{"Fabric":"French flax linen","Includes":"Duvet cover + 2 pillowcases","GSM":"165"}', now()),

  ('e0000000-0000-4000-8000-000000000012', 'd0000000-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000009',
   'Pour-Over Coffee Kit', 'pour-over-coffee-kit',
   'Glass dripper, server and a walnut stand.',
   'A borosilicate dripper and 600ml server on a walnut stand, with 50 unbleached filters to start.',
   'VRD-PCK-204', 4600, 5400, 2400, 47, 8, 'active', false,
   array['coffee','kitchen','pour-over'],
   '{"Capacity":"600 ml","Material":"Borosilicate glass + walnut","Includes":"50 filters"}', now())
on conflict (id) do nothing;

-- Product imagery (deterministic placeholders — swap for Supabase Storage URLs)
insert into public.product_images (product_id, image_url, alt_text, sort_order, is_primary)
select p.id,
       format('https://picsum.photos/seed/%s-%s/900/900', p.slug, g.i),
       p.name || ' — view ' || g.i,
       g.i - 1,
       g.i = 1
  from public.products p cross join generate_series(1, 3) as g(i)
 where p.id::text like 'e0000000%'
on conflict do nothing;

-- Variants for the two apparel products
insert into public.product_variants (product_id, name, sku, price, stock_quantity, attributes, sort_order) values
  ('e0000000-0000-4000-8000-000000000005', 'Small / White',  'TAG-OXF-101-S-WH', 3200, 18, '{"Size":"S","Colour":"White"}', 0),
  ('e0000000-0000-4000-8000-000000000005', 'Medium / White', 'TAG-OXF-101-M-WH', 3200, 22, '{"Size":"M","Colour":"White"}', 1),
  ('e0000000-0000-4000-8000-000000000005', 'Large / White',  'TAG-OXF-101-L-WH', 3200, 14, '{"Size":"L","Colour":"White"}', 2),
  ('e0000000-0000-4000-8000-000000000005', 'Medium / Sky',   'TAG-OXF-101-M-SK', 3400, 10, '{"Size":"M","Colour":"Sky"}',   3),
  ('e0000000-0000-4000-8000-000000000006', 'Small / Sand',   'TAG-LWD-102-S-SA', 5800,  9, '{"Size":"S","Colour":"Sand"}',  0),
  ('e0000000-0000-4000-8000-000000000006', 'Medium / Sand',  'TAG-LWD-102-M-SA', 5800, 11, '{"Size":"M","Colour":"Sand"}',  1),
  ('e0000000-0000-4000-8000-000000000006', 'Medium / Olive', 'TAG-LWD-102-M-OL', 5800,  8, '{"Size":"M","Colour":"Olive"}', 2)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Coupons — the scope trigger is vendor-oriented, so bypass it for seeding.
-- ---------------------------------------------------------------------------
alter table public.coupons disable trigger enforce_coupon_scope;
insert into public.coupons (code, description, discount_type, discount_value,
                            minimum_order_amount, maximum_discount, usage_limit,
                            per_user_limit, shop_id, expires_at) values
  ('WELCOME10', '10% off your first order', 'percentage', 10, 1000, 1500, 1000, 1, null, now() + interval '90 days'),
  ('FREESHIP',  'Flat ৳60 off any order',   'fixed',      60,    0, null, null, 3, null, now() + interval '180 days'),
  ('LUMEN15',   '15% off Lumen Audio',      'percentage', 15, 3000, 3000,  200, 2,
   'd0000000-0000-4000-8000-000000000001', now() + interval '60 days')
on conflict do nothing;
alter table public.coupons enable trigger enforce_coupon_scope;

-- ---------------------------------------------------------------------------
-- Customer profile extras
-- ---------------------------------------------------------------------------
insert into public.addresses (user_id, label, full_name, phone, address_line, area, city, postal_code, is_default)
values ('c0000000-0000-4000-8000-000000000001', 'Home', 'Ayesha Siddiqua', '+880 1811 220033',
        'House 42, Road 11', 'Banani', 'Dhaka', '1213', true)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- A couple of reviews (eligibility trigger bypassed for seeding only)
-- ---------------------------------------------------------------------------
alter table public.reviews disable trigger enforce_review_eligibility;
insert into public.reviews (product_id, user_id, shop_id, rating, title, content, verified_purchase, status) values
  ('e0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001',
   'd0000000-0000-4000-8000-000000000001', 5, 'Worth the money',
   'Wore these for a six-hour edit and forgot they were on. The case is genuinely protective too.', true, 'approved'),
  ('e0000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000001',
   'd0000000-0000-4000-8000-000000000002', 4, 'Great fabric, size up',
   'Lovely cotton and the collar sits well. Runs a touch slim in the shoulders.', true, 'approved')
on conflict do nothing;
alter table public.reviews enable trigger enforce_review_eligibility;

-- Refresh denormalised aggregates that the seed bypassed.
update public.shops s set product_count = (
  select count(*) from public.products p where p.shop_id = s.id and p.status = 'active');
