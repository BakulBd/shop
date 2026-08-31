-- ============================================================================
-- Bazario — 0024 · Fold the product view counter into the event stream
-- ============================================================================
-- `products.view_count` existed from migration 0003 and `increment_product_view()`
-- from 0010, but nothing ever called either: the column read 0 for every product
-- while `vendor_products` exposed it to sellers and the vendor assistant. A
-- number that is always zero is worse than no number, because it looks like an
-- answer.
--
-- Rather than have the page make a second round trip, the counter is now a side
-- effect of recording a 'product.viewed' event — the same call the funnel
-- already makes. There is exactly one writer, so the counter and the funnel can
-- no longer disagree.
-- ============================================================================

create or replace function public.record_event(
  p_type public.commerce_event,
  p_entity_type text default null,
  p_entity_id uuid default null,
  p_session_id text default null,
  p_value numeric default null,
  p_metadata jsonb default '{}'::jsonb
) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_shop uuid;
begin
  -- Derive the shop rather than trusting the caller for it.
  if p_entity_type = 'product' and p_entity_id is not null then
    select shop_id into v_shop from public.products where id = p_entity_id;
  elsif p_entity_type = 'shop' then
    v_shop := p_entity_id;
  end if;

  insert into public.commerce_events (
    type, user_id, session_id, entity_type, entity_id, shop_id, value, metadata)
  values (
    p_type, auth.uid(), left(coalesce(p_session_id, ''), 64), p_entity_type,
    p_entity_id, v_shop, p_value,
    case when jsonb_typeof(p_metadata) = 'object' then p_metadata else '{}'::jsonb end);

  -- The lifetime counter shown on the vendor's product list. Only active
  -- products are counted, so an unpublished draft cannot accrue views.
  if p_type = 'product.viewed' and p_entity_id is not null then
    update public.products
       set view_count = view_count + 1
     where id = p_entity_id and status = 'active';
  end if;
end; $$;

grant execute on function public.record_event(
  public.commerce_event, text, uuid, text, numeric, jsonb) to anon, authenticated;

-- `increment_product_view()` is now the second writer to a counter that should
-- have exactly one. Removing it means nobody can wire up a path that
-- double-counts, or that bumps the counter without leaving an event behind.
drop function if exists public.increment_product_view(uuid);
