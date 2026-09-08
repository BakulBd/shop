-- ============================================================================
-- Bazario — 0031 · Product questions, and better discovery
-- ============================================================================
-- Two gaps, both about a shopper who has not decided yet.
--
-- **Questions.** Reviews only exist after a purchase, so the one moment a
-- shopper most wants to ask something — before buying — had nowhere to do it.
-- Every unanswered "does this fit a 15-inch laptop?" is a sale that does not
-- happen, and the answer helps everyone who reads it afterwards.
--
-- **Discovery.** `also_bought` and `frequently_bought_together` both need order
-- history, so a young catalogue recommends nothing. What was missing was the
-- recommendation that works on day one: products that are genuinely *similar*,
-- computed from category, price band, tags and rating rather than from sales
-- that have not happened yet.
-- ============================================================================

do $$ begin
  create type public.question_status as enum ('pending', 'published', 'rejected');
exception when duplicate_object then null; end $$;

create table if not exists public.product_questions (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references public.products (id) on delete cascade,
  shop_id     uuid not null references public.shops (id) on delete cascade,
  user_id     uuid references public.profiles (id) on delete set null,

  body        text not null check (length(btrim(body)) between 5 and 1000),
  status      public.question_status not null default 'published',

  answer          text check (answer is null or length(btrim(answer)) between 1 and 2000),
  answered_by     uuid references public.profiles (id) on delete set null,
  answered_at     timestamptz,
  -- Whether the answer came from the seller or from another shopper. A buyer
  -- weighs those differently, so the interface must be able to say which.
  answered_by_shop boolean not null default false,

  helpful_count integer not null default 0 check (helpful_count >= 0),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists product_questions_product_idx
  on public.product_questions (product_id, created_at desc)
  where status = 'published';
create index if not exists product_questions_shop_idx
  on public.product_questions (shop_id, created_at desc);
-- The vendor's work queue: published questions nobody has answered.
create index if not exists product_questions_unanswered_idx
  on public.product_questions (shop_id, created_at)
  where answer is null and status = 'published';

drop trigger if exists set_updated_at on public.product_questions;
create trigger set_updated_at before update on public.product_questions
  for each row execute function public.set_updated_at();

alter table public.product_questions enable row level security;

-- Anyone may read a published question on a product they can see: the answers
-- are part of the listing.
drop policy if exists product_questions_select on public.product_questions;
create policy product_questions_select on public.product_questions for select to anon, authenticated
  using (
    (status = 'published' and public.product_is_public(product_id))
    or user_id = auth.uid()
    or public.owns_shop(shop_id)
    or public.has_permission('reviews.moderate')
  );

grant select on public.product_questions to anon, authenticated;

-- ---------------------------------------------------------------------------
-- ask_question — a signed-in shopper asking.
-- ---------------------------------------------------------------------------
create or replace function public.ask_question(p_product_id uuid, p_body text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_shop uuid; v_recent int; v_moderate boolean;
begin
  if v_uid is null then
    raise exception 'Please sign in to ask a question.' using errcode = '28000';
  end if;
  if not public.product_is_public(p_product_id) then
    raise exception 'This product is not available.' using errcode = 'P0002';
  end if;
  if length(btrim(coalesce(p_body, ''))) < 5 then
    raise exception 'Write a little more so the shop can answer.' using errcode = '22023';
  end if;

  -- A question box is a spam target. Five an hour is generous for a person and
  -- useless for a script.
  select count(*) into v_recent from public.product_questions
   where user_id = v_uid and created_at > now() - interval '1 hour';
  if v_recent >= 5 then
    raise exception 'You have asked several questions already. Try again later.'
      using errcode = 'P0001';
  end if;

  select shop_id into v_shop from public.products where id = p_product_id;

  select coalesce((value ->> 'review_approval_required')::boolean, false) into v_moderate
    from public.settings where key = 'moderation';

  insert into public.product_questions (product_id, shop_id, user_id, body, status)
  values (p_product_id, v_shop, v_uid, btrim(p_body),
          case when v_moderate then 'pending'::public.question_status
               else 'published'::public.question_status end);

  perform public.notify_user(
    (select owner_id from public.shops where id = v_shop),
    'New question',
    format('Someone asked about "%s".', (select name from public.products where id = p_product_id)),
    'product', '/vendor/questions',
    jsonb_build_object('product_id', p_product_id));

  return jsonb_build_object('ok', true, 'moderated', coalesce(v_moderate, false));
end; $$;

grant execute on function public.ask_question(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- answer_question — the seller, or an administrator stepping in.
-- ---------------------------------------------------------------------------
create or replace function public.answer_question(p_question_id uuid, p_answer text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare q record; v_is_shop boolean;
begin
  select * into q from public.product_questions where id = p_question_id;
  if not found then
    raise exception 'Question not found.' using errcode = 'P0002';
  end if;

  v_is_shop := public.owns_shop(q.shop_id);
  if not (v_is_shop or public.has_permission('reviews.moderate')) then
    raise exception 'You cannot answer this question.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_answer, ''))) = 0 then
    raise exception 'Write an answer first.' using errcode = '22023';
  end if;

  update public.product_questions
     set answer = btrim(p_answer),
         answered_by = auth.uid(),
         answered_at = now(),
         answered_by_shop = v_is_shop,
         status = 'published'
   where id = p_question_id;

  if q.user_id is not null then
    perform public.notify_user(q.user_id, 'Your question was answered',
      format('The shop replied to your question about "%s".',
             (select name from public.products where id = q.product_id)),
      'product', '/products/' || (select slug from public.products where id = q.product_id),
      jsonb_build_object('question_id', p_question_id));
  end if;

  return jsonb_build_object('ok', true);
end; $$;

grant execute on function public.answer_question(uuid, text) to authenticated;

create or replace function public.moderate_question(p_question_id uuid, p_status public.question_status)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare q record;
begin
  select * into q from public.product_questions where id = p_question_id;
  if not found then
    raise exception 'Question not found.' using errcode = 'P0002';
  end if;
  if not (public.owns_shop(q.shop_id) or public.has_permission('reviews.moderate')) then
    raise exception 'You cannot moderate this question.' using errcode = '42501';
  end if;

  update public.product_questions set status = p_status where id = p_question_id;
  perform public.log_audit('question.' || p_status, 'product_question', p_question_id::text, null, null);
  return jsonb_build_object('ok', true, 'status', p_status);
end; $$;

grant execute on function public.moderate_question(uuid, public.question_status) to authenticated;

-- ---------------------------------------------------------------------------
-- product_questions_for — what the product page renders.
-- Answered questions first: they are the ones that help someone decide.
-- ---------------------------------------------------------------------------
create or replace function public.product_questions_for(p_product_id uuid, p_limit integer default 10)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  return coalesce((
    select jsonb_agg(row_to_json(t)) from (
      select q.id, q.body, q.answer, q.answered_at, q.answered_by_shop, q.created_at,
             q.helpful_count,
             -- Only a first name. A question is public and nobody agreed to
             -- have their full name attached to it forever.
             split_part(coalesce(p.full_name, 'A shopper'), ' ', 1) as asked_by
        from public.product_questions q
        left join public.profiles p on p.id = q.user_id
       where q.product_id = p_product_id and q.status = 'published'
       order by (q.answer is not null) desc, q.helpful_count desc, q.created_at desc
       limit least(greatest(p_limit, 1), 50)) t), '[]'::jsonb);
end; $$;

grant execute on function public.product_questions_for(uuid, integer) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- similar_products — the recommendation that works on an empty catalogue.
--
-- `also_bought` needs orders and `frequently_bought_together` needs baskets;
-- both return nothing on a new marketplace, which is exactly when a shopper is
-- most likely to be looking at a lonely product page. This one only needs the
-- catalogue itself.
--
-- Scored rather than filtered, so a thin category still produces something:
-- same category, a comparable price, shared tags and a decent rating all add
-- up, and the best few win.
-- ---------------------------------------------------------------------------
create or replace function public.similar_products(p_product_id uuid, p_limit integer default 8)
returns table (id uuid, name text, slug text, price numeric, compare_at_price numeric,
               rating_average numeric, rating_count integer, image_url text,
               shop_name text, shop_slug text, score bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare
  -- Resolved up front so the query below cannot collide with the OUT
  -- parameters — the mistake that made `also_bought` silently return nothing
  -- until migration 0021.
  v_category uuid; v_price numeric; v_tags text[]; v_shop uuid; v_path text;
begin
  select pr.category_id, pr.price, pr.tags, pr.shop_id, c.path
    into v_category, v_price, v_tags, v_shop, v_path
    from public.products pr
    left join public.categories c on c.id = pr.category_id
   where pr.id = p_product_id;

  if v_price is null then return; end if;

  return query
  select scored.pid, scored.pname, scored.pslug, scored.pprice, scored.pcompare,
         scored.prating, scored.pcount, scored.pimage, scored.sname, scored.sslug,
         scored.total
    from (
      select p.id as pid, p.name as pname, p.slug as pslug, p.price as pprice,
             p.compare_at_price as pcompare, p.rating_average as prating,
             p.rating_count as pcount, s.name as sname, s.slug as sslug,
             p.sold_count as psold,
             (select pi.image_url from public.product_images pi
               where pi.product_id = p.id
               order by pi.is_primary desc, pi.sort_order limit 1) as pimage,
             (
               -- Same category is the strongest signal a catalogue offers, and
               -- a sibling category is worth something too.
               case when p.category_id = v_category then 40
                    when v_path is not null and c.path like left(v_path, 8) || '%' then 18
                    else 0 end
               -- A comparable price means a comparable product. Within 35%
               -- either way counts, and closer scores higher.
               + case when v_price > 0 and abs(p.price - v_price) / v_price <= 0.35
                      then greatest(25 - floor(abs(p.price - v_price) / v_price * 40)::int, 0)
                      else 0 end
               -- Shared tags, capped so a product tagged twenty times cannot
               -- dominate every recommendation on the site.
               + least(coalesce(cardinality(array(
                   select unnest(coalesce(p.tags, '{}')::text[])
                   intersect
                   select unnest(coalesce(v_tags, '{}')::text[]))), 0) * 8, 24)
               -- A nudge towards things people liked, never enough to override
               -- relevance.
               + least(floor(coalesce(p.rating_average, 0))::int * 2, 10)
               -- Prefer another seller: six products from one shop is a
               -- catalogue page, not a recommendation.
               + case when p.shop_id <> v_shop then 6 else 0 end
             )::bigint as total
        from public.products p
        join public.shops s on s.id = p.shop_id and s.status = 'active'
        left join public.categories c on c.id = p.category_id
       where p.status = 'active'
         and p.id <> p_product_id
         and (p.stock_quantity > 0 or not p.track_inventory or p.allow_backorder)
    ) scored
   -- Something with nothing in common is not a recommendation.
   where scored.total > 10
   order by scored.total desc, scored.psold desc
   limit least(greatest(p_limit, 1), 24);
end; $$;

grant execute on function public.similar_products(uuid, integer) to anon, authenticated;
