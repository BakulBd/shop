-- ============================================================================
-- Bazario — 0028 · Payout permissions
-- ============================================================================
-- Nothing but two new values on `admin_permission`, alone in their own file.
--
-- Postgres refuses to use an enum value in the same transaction that added it
-- ("unsafe use of new value"), and the migration runner wraps each file in one.
-- So the values are committed here and used from 0029 onward. A one-statement
-- migration looks like an accident; it is the only way this works.
-- ============================================================================

alter type public.admin_permission add value if not exists 'payouts.read';
alter type public.admin_permission add value if not exists 'payouts.write';
