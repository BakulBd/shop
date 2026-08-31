-- ============================================================================
-- Bazario — 0006 · Indexes
-- ============================================================================
-- Chosen from the actual query shapes in src/lib/queries/*.
-- ============================================================================

-- profiles --------------------------------------------------------------------
create index if not exists profiles_role_idx        on public.profiles (role);
create index if not exists profiles_status_idx      on public.profiles (status);
create index if not exists profiles_created_at_idx  on public.profiles (created_at desc);
create index if not exists profiles_email_trgm_idx  on public.profiles using gin (email extensions.gin_trgm_ops);
create index if not exists profiles_name_trgm_idx   on public.profiles using gin (full_name extensions.gin_trgm_ops);

-- admin permissions -----------------------------------------------------------
create index if not exists admin_permissions_user_idx on public.admin_permissions (user_id);

-- shops -----------------------------------------------------------------------
create index if not exists shops_owner_idx    on public.shops (owner_id);
create index if not exists shops_slug_idx     on public.shops (slug);
create index if not exists shops_status_idx   on public.shops (status);
create index if not exists shops_active_idx   on public.shops (created_at desc) where status = 'active';
create index if not exists shops_name_trgm_idx on public.shops using gin (name extensions.gin_trgm_ops);

-- applications ----------------------------------------------------------------
create index if not exists applications_user_idx    on public.shopkeeper_applications (user_id);
create index if not exists applications_status_idx  on public.shopkeeper_applications (status, created_at desc);

-- categories ------------------------------------------------------------------
create index if not exists categories_parent_idx on public.categories (parent_id);
create index if not exists categories_slug_idx   on public.categories (slug);
create index if not exists categories_status_idx on public.categories (status, sort_order);
create index if not exists categories_path_idx   on public.categories (path text_pattern_ops);

-- products --------------------------------------------------------------------
create index if not exists products_shop_idx       on public.products (shop_id);
create index if not exists products_category_idx   on public.products (category_id);
create index if not exists products_slug_idx       on public.products (slug);
create index if not exists products_status_idx     on public.products (status);
create index if not exists products_created_idx    on public.products (created_at desc);
create index if not exists products_price_idx      on public.products (price);
create index if not exists products_search_idx     on public.products using gin (search_vector);
create index if not exists products_name_trgm_idx  on public.products using gin (name extensions.gin_trgm_ops);
create index if not exists products_tags_idx       on public.products using gin (tags);
-- Partial indexes for the hot storefront paths.
create index if not exists products_public_recent_idx
  on public.products (published_at desc nulls last) where status = 'active';
create index if not exists products_public_popular_idx
  on public.products (sold_count desc) where status = 'active';
create index if not exists products_public_rating_idx
  on public.products (rating_average desc, rating_count desc) where status = 'active';
create index if not exists products_featured_idx
  on public.products (created_at desc) where status = 'active' and featured;
create index if not exists products_low_stock_idx
  on public.products (shop_id, stock_quantity) where track_inventory;

-- catalogue children ----------------------------------------------------------
create index if not exists product_images_product_idx  on public.product_images (product_id, sort_order);
create index if not exists product_variants_product_idx on public.product_variants (product_id, sort_order);
create index if not exists inventory_movements_product_idx on public.inventory_movements (product_id, created_at desc);
create index if not exists inventory_movements_shop_idx    on public.inventory_movements (shop_id, created_at desc);

-- cart / wishlist -------------------------------------------------------------
create index if not exists cart_items_cart_idx     on public.cart_items (cart_id);
create index if not exists cart_items_product_idx  on public.cart_items (product_id);
create index if not exists wishlist_items_wishlist_idx on public.wishlist_items (wishlist_id, created_at desc);
create index if not exists wishlist_items_product_idx  on public.wishlist_items (product_id);

-- addresses -------------------------------------------------------------------
create index if not exists addresses_user_idx on public.addresses (user_id, is_default desc, created_at desc);

-- orders ----------------------------------------------------------------------
create index if not exists orders_user_idx        on public.orders (user_id, created_at desc);
create index if not exists orders_status_idx      on public.orders (order_status, created_at desc);
create index if not exists orders_payment_idx     on public.orders (payment_status);
create index if not exists orders_number_idx      on public.orders (order_number);
create index if not exists orders_created_idx     on public.orders (created_at desc);
create index if not exists order_shops_order_idx  on public.order_shops (order_id);
create index if not exists order_shops_shop_idx   on public.order_shops (shop_id, created_at desc);
create index if not exists order_shops_status_idx on public.order_shops (shop_id, status);
create index if not exists order_items_order_idx  on public.order_items (order_id);
create index if not exists order_items_shop_idx   on public.order_items (shop_id, created_at desc);
create index if not exists order_items_product_idx on public.order_items (product_id);
create index if not exists order_items_ordershop_idx on public.order_items (order_shop_id);
create index if not exists order_events_order_idx on public.order_events (order_id, created_at);

-- payments / coupons ----------------------------------------------------------
create index if not exists payments_order_idx     on public.payments (order_id);
create index if not exists payments_status_idx    on public.payments (status, created_at desc);
create index if not exists coupons_shop_idx       on public.coupons (shop_id);
create index if not exists coupons_status_idx     on public.coupons (status, expires_at);
create index if not exists coupon_redemptions_user_idx on public.coupon_redemptions (coupon_id, user_id);

-- community -------------------------------------------------------------------
create index if not exists reviews_product_idx  on public.reviews (product_id, created_at desc);
create index if not exists reviews_user_idx     on public.reviews (user_id, created_at desc);
create index if not exists reviews_shop_idx     on public.reviews (shop_id, created_at desc);
create index if not exists reviews_status_idx   on public.reviews (status, created_at desc);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_unread_idx on public.notifications (user_id) where not read;
create index if not exists banners_placement_idx on public.banners (placement, sort_order) where status = 'active';
create index if not exists reports_status_idx    on public.reports (status, created_at desc);
create index if not exists reports_target_idx    on public.reports (target_type, target_id);
create index if not exists audit_logs_actor_idx  on public.audit_logs (actor_id, created_at desc);
create index if not exists audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);
create index if not exists audit_logs_created_idx on public.audit_logs (created_at desc);
