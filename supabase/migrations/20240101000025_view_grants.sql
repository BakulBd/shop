-- ============================================================================
-- Bazario — 0025 · Repair the view grants
-- ============================================================================
-- Two grant defects, both found by asserting on rendered content rather than on
-- HTTP status codes.
--
-- 1. `public_profiles` was unreadable by anyone.
--
--    Migration 0008 granted it at line 85, then ran
--        revoke all on all tables in schema public from anon, authenticated;
--    at line 495 as part of its least-privilege pass. In Postgres, ALL TABLES
--    includes views, so that revoke silently took the grant back, and the
--    re-grants that follow it never mentioned the view again.
--
--    The effect was invisible because every read of it went through a
--    PostgREST embed, and the query layer logs an embed failure and returns an
--    empty list. So product pages showed "Reviews (0)" for products that had
--    reviews; the admin applications, shops, reviews and reports lists rendered
--    without the person attached to each row. Nothing errored. It just looked
--    like there was no data.
--
-- 2. `vendor_products` and `vendor_product_variants` were readable by `anon`.
--
--    These carry `cost_price` — the column 0011 revoked from the base tables in
--    the first place. They were created *after* 0008's revoke, so Supabase's
--    default privileges (`alter default privileges ... grant all on tables to
--    anon, authenticated`) attached a grant nobody wrote.
--
--    No cost price actually leaked: both views carry an ownership predicate and
--    an anonymous caller matches no rows, which is why this survived the audit.
--    But a margin view readable by the public role is defence resting on one
--    predicate. The grant is surplus, so it goes.
-- ============================================================================

-- 1. Names and avatars, for review authors and admin lists. Nothing else is in
--    the view — no email, no phone, no role, no status.
grant select on public.public_profiles to anon, authenticated;

-- 2. Margin data is for the owner and for admins holding products.read. The
--    predicate inside each view still decides which rows; this makes the role
--    boundary explicit rather than incidental.
revoke all on public.vendor_products from anon;
revoke all on public.vendor_product_variants from anon;
grant select on public.vendor_products to authenticated;
grant select on public.vendor_product_variants to authenticated;
