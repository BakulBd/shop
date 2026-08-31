-- ============================================================================
-- Bazario — seed (safe for any environment)
-- ============================================================================
-- Categories and banner slots only. No users, no credentials.
-- For a fully populated local playground run supabase/seed_demo.sql instead.
-- ============================================================================

insert into public.categories (id, parent_id, name, slug, description, icon, sort_order, featured) values
  ('11111111-0000-4000-8000-000000000001', null, 'Electronics',       'electronics',        'Phones, laptops, audio and everything powered.', 'Smartphone', 1, true),
  ('11111111-0000-4000-8000-000000000002', null, 'Fashion',           'fashion',            'Clothing, footwear and accessories.',            'Shirt',      2, true),
  ('11111111-0000-4000-8000-000000000003', null, 'Home & Living',     'home-living',        'Furniture, decor and kitchen essentials.',       'Sofa',       3, true),
  ('11111111-0000-4000-8000-000000000004', null, 'Beauty & Health',   'beauty-health',      'Skincare, wellness and personal care.',          'Sparkles',   4, true),
  ('11111111-0000-4000-8000-000000000005', null, 'Groceries',         'groceries',          'Daily essentials and fresh picks.',              'ShoppingBasket', 5, true),
  ('11111111-0000-4000-8000-000000000006', null, 'Sports & Outdoors', 'sports-outdoors',    'Fitness gear and outdoor equipment.',            'Dumbbell',   6, true),
  ('11111111-0000-4000-8000-000000000007', null, 'Books & Stationery','books-stationery',   'Reading, writing and desk supplies.',            'BookOpen',   7, true),
  ('11111111-0000-4000-8000-000000000008', null, 'Toys & Baby',       'toys-baby',          'Play, learning and nursery.',                    'Baby',       8, true)
on conflict (id) do nothing;

insert into public.categories (id, parent_id, name, slug, sort_order) values
  ('22222222-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'Smartphones',    'smartphones',    1),
  ('22222222-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'Laptops',        'laptops',        2),
  ('22222222-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000001', 'Audio',          'audio',          3),
  ('22222222-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000001', 'Wearables',      'wearables',      4),
  ('22222222-0000-4000-8000-000000000005', '11111111-0000-4000-8000-000000000002', 'Men''s Clothing', 'mens-clothing',  1),
  ('22222222-0000-4000-8000-000000000006', '11111111-0000-4000-8000-000000000002', 'Women''s Clothing','womens-clothing',2),
  ('22222222-0000-4000-8000-000000000007', '11111111-0000-4000-8000-000000000002', 'Footwear',       'footwear',       3),
  ('22222222-0000-4000-8000-000000000008', '11111111-0000-4000-8000-000000000002', 'Bags & Accessories','bags-accessories',4),
  ('22222222-0000-4000-8000-000000000009', '11111111-0000-4000-8000-000000000003', 'Kitchen',        'kitchen',        1),
  ('22222222-0000-4000-8000-000000000010', '11111111-0000-4000-8000-000000000003', 'Furniture',      'furniture',      2),
  ('22222222-0000-4000-8000-000000000011', '11111111-0000-4000-8000-000000000003', 'Home Decor',     'home-decor',     3),
  ('22222222-0000-4000-8000-000000000012', '11111111-0000-4000-8000-000000000004', 'Skincare',       'skincare',       1),
  ('22222222-0000-4000-8000-000000000013', '11111111-0000-4000-8000-000000000004', 'Haircare',       'haircare',       2),
  ('22222222-0000-4000-8000-000000000014', '11111111-0000-4000-8000-000000000006', 'Fitness',        'fitness',        1),
  ('22222222-0000-4000-8000-000000000015', '11111111-0000-4000-8000-000000000007', 'Fiction',        'fiction',        1)
on conflict (id) do nothing;

insert into public.banners (id, title, subtitle, placement, cta_label, link, sort_order, status) values
  ('33333333-0000-4000-8000-000000000001',
   'Every maker. One marketplace.',
   'Discover independent shops, verified vendors and thousands of products — delivered to your door.',
   'home_hero', 'Start browsing', '/products', 1, 'active'),
  ('33333333-0000-4000-8000-000000000002',
   'Open your shop in minutes',
   'Join a growing marketplace with zero listing fees and tools built for small businesses.',
   'home_secondary', 'Become a vendor', '/vendor/apply', 2, 'active')
on conflict (id) do nothing;
