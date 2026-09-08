-- ============================================================================
-- Bazario — 0034 · Reviews that earn their place, and buying again
-- ============================================================================
-- Reviews existed but were a flat list: newest first, no way to find the
-- critical ones, no way for readers to say which were useful. On every large
-- marketplace the review section is the single most-read part of a product
-- page, and a flat list wastes it — the three-star review explaining *why* is
-- worth more than twenty five-star ones saying "good".
--
-- So: helpfulness voting, filtering by rating and by photo, and sorting that
-- can surface the most useful rather than the most recent.
--
-- Plus `reorder_into_cart()`. Buying the same thing again is one of the most
-- common things anybody does on a marketplace, and it was a manual re-search
-- of every line.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- review_votes — one vote per person per review.
-- ---------------------------------------------------------------------------
create table if not exists public.review_votes (
  review_id  uuid not null references public.reviews (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  helpful    boolean not null,
  created_at timestamptz not null default now(),
  primary key (review_id, user_id)
);

create index if not exists review_votes_review_idx on public.review_votes (review_id);

-- Denormalised onto the review so the listing does not aggregate per row.
alter table public.reviews
  add column if not exists helpful_count integer not null default 0,
  add column if not exists unhelpful_count integer not null default 0;

alter table public.review_votes enable row level security;

drop policy if exists review_votes_own on public.review_votes;
create policy review_votes_own on public.review_votes for select to authenticated
  using (user_id = auth.uid());
grant select on public.review_votes to authenticated;

-- ---------------------------------------------------------------------------
-- vote_review — helpful or not, changeable, and never on your own review.
-- ---------------------------------------------------------------------------
create or replace function public.vote_review(p_review_id uuid, p_helpful boolean)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); r record; v_existing record;
begin
  if v_uid is null then
    raise exception 'Please sign in to vote.' using errcode = '28000';
  end if;

  select * into r from public.reviews where id = p_review_id and status = 'approved';
  if not found then
    raise exception 'That review is not available.' using errcode = 'P0002';
  end if;
  if r.user_id = v_uid then
    -- Voting for yourself is not feedback, it is inflation.
    raise exception 'You cannot vote on your own review.' using errcode = 'P0001';
  end if;

  select * into v_existing from public.review_votes
   where review_id = p_review_id and user_id = v_uid;

  if found and v_existing.helpful = p_helpful then
    -- Pressing the same button again takes the vote back.
    delete from public.review_votes where review_id = p_review_id and user_id = v_uid;
    update public.reviews
       set helpful_count = greatest(helpful_count - (case when p_helpful then 1 else 0 end), 0),
           unhelpful_count = greatest(unhelpful_count - (case when p_helpful then 0 else 1 end), 0)
     where id = p_review_id;
    return jsonb_build_object('ok', true, 'vote', null);
  end if;

  insert into public.review_votes (review_id, user_id, helpful)
  values (p_review_id, v_uid, p_helpful)
  on conflict (review_id, user_id) do update set helpful = excluded.helpful;

  -- Recount rather than increment: a changed vote has to move both counters,
  -- and a recount cannot drift the way paired increments can.
  update public.reviews r2
     set helpful_count = (select count(*) from public.review_votes v
                           where v.review_id = p_review_id and v.helpful),
         unhelpful_count = (select count(*) from public.review_votes v
                             where v.review_id = p_review_id and not v.helpful)
   where r2.id = p_review_id;

  return jsonb_build_object('ok', true, 'vote', p_helpful);
end; $$;

grant execute on function public.vote_review(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- product_reviews_page — the listing, with the controls a reader needs.
--
-- One function rather than a query builder in the application, so the ordering
-- rules live next to the data and every surface sorts identically.
-- ---------------------------------------------------------------------------
create or replace function public.product_reviews_page(
  p_product_id uuid,
  p_sort text default 'helpful',        -- helpful | recent | rating_high | rating_low
  p_rating integer default null,        -- filter to one star rating
  p_with_photos boolean default false,
  p_limit integer default 10,
  p_offset integer default 0
) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_total bigint; v_rows jsonb; v_uid uuid := auth.uid();
begin
  select count(*) into v_total
    from public.reviews r
   where r.product_id = p_product_id and r.status = 'approved'
     and (p_rating is null or r.rating = p_rating)
     and (not p_with_photos or cardinality(r.images) > 0);

  select coalesce(jsonb_agg(row_to_json(t) order by t.ord), '[]'::jsonb) into v_rows
    from (
      select r.id, r.rating, r.title, r.content, r.images, r.created_at,
             r.verified_purchase, r.helpful_count, r.unhelpful_count,
             r.vendor_reply, r.vendor_replied_at,
             -- A first name only. A review is public; a full name was never
             -- consented to being attached to it forever.
             split_part(coalesce(p.full_name, 'A shopper'), ' ', 1) as author,
             p.avatar_url,
             -- So the interface can show which way this reader already voted.
             (select v.helpful from public.review_votes v
               where v.review_id = r.id and v.user_id = v_uid) as my_vote,
             case p_sort
               -- Default. A verified purchase outranks an unverified one at the
               -- same score, because it is worth more.
               when 'recent' then row_number() over (order by r.created_at desc)
               when 'rating_high' then row_number() over (order by r.rating desc, r.helpful_count desc)
               when 'rating_low' then row_number() over (order by r.rating asc, r.helpful_count desc)
               else row_number() over (
                 order by (r.helpful_count - r.unhelpful_count) desc,
                          r.verified_purchase desc,
                          cardinality(r.images) desc,
                          r.created_at desc)
             end as ord
        from public.reviews r
        left join public.profiles p on p.id = r.user_id
       where r.product_id = p_product_id and r.status = 'approved'
         and (p_rating is null or r.rating = p_rating)
         and (not p_with_photos or cardinality(r.images) > 0)
       order by ord
       limit least(greatest(p_limit, 1), 50)
      offset greatest(p_offset, 0)
    ) t;

  return jsonb_build_object(
    'total', v_total,
    'reviews', v_rows,
    -- The facet counts, so the filter buttons can show how many are behind each
    -- one rather than leading somebody to an empty list.
    'breakdown', coalesce((
      select jsonb_object_agg(rating::text, n) from (
        select rating, count(*) as n from public.reviews
         where product_id = p_product_id and status = 'approved'
         group by rating) b), '{}'::jsonb),
    'with_photos', (select count(*) from public.reviews
                     where product_id = p_product_id and status = 'approved'
                       and cardinality(images) > 0));
end; $$;

grant execute on function public.product_reviews_page(uuid, text, integer, boolean, integer, integer)
  to anon, authenticated;

-- ---------------------------------------------------------------------------
-- reorder_into_cart — buying the same thing again.
--
-- Reports what it could not do rather than silently dropping lines. A product
-- that has been withdrawn, gone out of stock or changed price since the
-- original order is exactly what somebody needs telling about, and the price is
-- read live so a reorder is never quietly cheaper or dearer than it looks.
-- ---------------------------------------------------------------------------
create or replace function public.reorder_into_cart(p_order_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid(); o record; it record;
  v_added int := 0; v_issues jsonb := '[]'::jsonb; v_price numeric;
begin
  if v_uid is null then
    raise exception 'Please sign in.' using errcode = '28000';
  end if;

  select * into o from public.orders where id = p_order_id;
  if not found or o.user_id <> v_uid then
    raise exception 'That order could not be found.' using errcode = 'P0002';
  end if;

  for it in
    select oi.product_id, oi.variant_id, oi.quantity, oi.product_name_snapshot,
           oi.unit_price as was_price
      from public.order_items oi
     where oi.order_id = p_order_id
  loop
    if not public.product_is_public(it.product_id) then
      v_issues := v_issues || jsonb_build_object(
        'name', it.product_name_snapshot, 'reason', 'no_longer_sold');
      continue;
    end if;

    begin
      perform public.add_to_cart(it.product_id, it.variant_id, it.quantity);
      v_added := v_added + 1;

      -- Say so when the price has moved. A reorder that silently costs more is
      -- the kind of surprise that ends a customer relationship.
      select (public.effective_price(it.product_id) ->> 'price')::numeric into v_price;
      if v_price is not null and v_price <> it.was_price then
        v_issues := v_issues || jsonb_build_object(
          'name', it.product_name_snapshot,
          'reason', case when v_price > it.was_price then 'price_up' else 'price_down' end,
          'was', it.was_price, 'now', v_price);
      end if;
    exception when others then
      -- add_to_cart raises for out of stock, a withdrawn variant, or a
      -- quantity above what is left. Any of those is worth reporting, not
      -- worth failing the whole reorder over.
      v_issues := v_issues || jsonb_build_object(
        'name', it.product_name_snapshot, 'reason', 'unavailable', 'detail', sqlerrm);
    end;
  end loop;

  return jsonb_build_object('ok', true, 'added', v_added, 'issues', v_issues);
end; $$;

grant execute on function public.reorder_into_cart(uuid) to authenticated;
