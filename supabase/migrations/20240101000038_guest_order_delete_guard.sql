-- ============================================================================
-- Bazario — 0038 · An unqualified DELETE that only fails on Supabase
-- ============================================================================
-- `place_guest_order()` clears its temporary working table with
--
--     delete from _guest_lines;
--
-- which is valid SQL, passes every test in the PGlite suite, and fails on the
-- live project with "DELETE requires a WHERE clause". Supabase enables a
-- safe-update guard that refuses unqualified DELETE and UPDATE — a good default
-- that has saved plenty of production data, and one PGlite does not implement.
--
-- Worth recording rather than quietly patching: this is a class of bug the
-- in-process suite structurally cannot catch, and the only reason it was found
-- before launch is that `verify:ui` places a real guest order against the real
-- project. A green database suite is not evidence that a function runs on
-- Supabase.
--
-- The fix is `where true`, which satisfies the guard and changes nothing else.
-- ============================================================================

do $$
declare v_src text;
begin
  select pg_get_functiondef(p.oid) into v_src
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'place_guest_order';

  v_src := replace(v_src, 'delete from _guest_lines;', 'delete from _guest_lines where true;');

  if v_src not like '%delete from _guest_lines where true;%' then
    raise exception 'place_guest_order does not contain the expected DELETE; update migration 0038.';
  end if;

  execute v_src;
end $$;
