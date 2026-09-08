-- ============================================================================
-- Bazario — 0030 · Transactional email
-- ============================================================================
-- Every order so far has produced an in-app notification and nothing else. A
-- customer who buys something and closes the tab has no record that it
-- happened, which is not a missing nicety — a receipt is the normal proof of
-- purchase and people expect one in their inbox.
--
-- The design is an outbox rather than a direct send, for three reasons:
--
--   **Sending must not be able to fail a transaction.** An order that succeeded
--   and then rolled back because an SMTP host was slow would be far worse than
--   a late email.
--
--   **A provider outage must not lose mail.** Rows sit in the outbox until
--   something delivers them, with attempts counted and the last error kept.
--
--   **There is one writer.** `notify_user()` already exists and is called from
--   every place that has news worth sending. Extending it means no code path
--   can send a notification and forget the email, or vice versa.
--
-- Nothing here sends anything. A cron drains the queue, which is also what
-- makes the whole thing testable without a mail server.
-- ============================================================================

do $$ begin
  create type public.email_status as enum ('queued', 'sending', 'sent', 'failed', 'skipped');
exception when duplicate_object then null; end $$;

create table if not exists public.email_outbox (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid references public.profiles (id) on delete set null,
  to_email     text not null,
  to_name      text,

  template     text not null,     -- which layout to render
  subject      text not null,
  -- Everything the template needs, resolved at enqueue time. A template must
  -- never re-query: an email describing an order should say what was true when
  -- it was sent, not when it was finally delivered.
  payload      jsonb not null default '{}'::jsonb,

  status       public.email_status not null default 'queued',
  attempts     integer not null default 0,
  last_error   text,
  provider     text,
  provider_ref text,

  -- Lets a send be delayed without a separate scheduler.
  send_after   timestamptz not null default now(),
  sent_at      timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists email_outbox_pending_idx
  on public.email_outbox (send_after)
  where status = 'queued';
create index if not exists email_outbox_user_idx on public.email_outbox (user_id, created_at desc);

-- Nothing about an order changes twice for the same reason, so an accidental
-- double-enqueue is a bug worth preventing rather than de-duplicating later.
create unique index if not exists email_outbox_dedupe_idx
  on public.email_outbox (user_id, template, (payload ->> 'dedupe_key'))
  where payload ? 'dedupe_key';

drop trigger if exists set_updated_at on public.email_outbox;
create trigger set_updated_at before update on public.email_outbox
  for each row execute function public.set_updated_at();

alter table public.email_outbox enable row level security;

-- Mail contains addresses and order contents. Only operators see the queue, and
-- even they read it through a permission rather than by role.
drop policy if exists email_outbox_admin on public.email_outbox;
create policy email_outbox_admin on public.email_outbox for select to authenticated
  using (public.has_permission('settings.write'));
grant select on public.email_outbox to authenticated;

-- ---------------------------------------------------------------------------
-- enqueue_email — the only way something joins the queue.
-- ---------------------------------------------------------------------------
create or replace function public.enqueue_email(
  p_user_id uuid,
  p_template text,
  p_subject text,
  p_payload jsonb default '{}'::jsonb,
  p_send_after timestamptz default null
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare v_profile record; v_id uuid; v_marketing boolean;
begin
  select id, email, full_name into v_profile from public.profiles where id = p_user_id;
  if not found or v_profile.email is null or v_profile.email = '' then
    return null;
  end if;

  -- Marketing is opt-in and separate. Transactional mail about a purchase the
  -- person actually made is not, and switching off promotions must not stop a
  -- receipt arriving.
  if p_template like 'marketing.%' then
    select coalesce(marketing_on, false) into v_marketing
      from public.shopper_preferences where user_id = p_user_id;
    if not coalesce(v_marketing, false) then
      insert into public.email_outbox (user_id, to_email, to_name, template, subject, payload, status)
      values (p_user_id, v_profile.email, v_profile.full_name, p_template, p_subject, p_payload, 'skipped')
      returning id into v_id;
      return v_id;
    end if;
  end if;

  insert into public.email_outbox (
    user_id, to_email, to_name, template, subject, payload, send_after)
  values (
    p_user_id, v_profile.email, v_profile.full_name, p_template, p_subject,
    p_payload, coalesce(p_send_after, now()))
  on conflict do nothing
  returning id into v_id;

  return v_id;
end; $$;

revoke all on function public.enqueue_email(uuid, text, text, jsonb, timestamptz)
  from public, anon, authenticated;
grant execute on function public.enqueue_email(uuid, text, text, jsonb, timestamptz) to service_role;

-- ---------------------------------------------------------------------------
-- claim_emails — the sender taking a batch.
--
-- `for update skip locked` is what makes it safe to run two senders at once:
-- each claims different rows rather than both sending the same message.
-- ---------------------------------------------------------------------------
create or replace function public.claim_emails(p_limit integer default 25)
returns setof public.email_outbox
language plpgsql volatile security definer set search_path = ''
as $$
begin
  return query
  with claimed as (
    select id from public.email_outbox
     where status = 'queued' and send_after <= now() and attempts < 5
     order by send_after
     limit greatest(least(p_limit, 100), 1)
     for update skip locked
  )
  update public.email_outbox o
     set status = 'sending', attempts = o.attempts + 1, updated_at = now()
    from claimed
   where o.id = claimed.id
  returning o.*;
end; $$;

revoke all on function public.claim_emails(integer) from public, anon, authenticated;
grant execute on function public.claim_emails(integer) to service_role;

create or replace function public.mark_email_sent(
  p_id uuid, p_provider text, p_provider_ref text default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.email_outbox
     set status = 'sent', provider = p_provider, provider_ref = p_provider_ref,
         sent_at = now(), last_error = null
   where id = p_id;
end; $$;

create or replace function public.mark_email_failed(p_id uuid, p_error text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.email_outbox
     set -- Five attempts, backing off, then it stops and waits for a human.
         status = case when attempts >= 5 then 'failed'::public.email_status
                       else 'queued'::public.email_status end,
         send_after = now() + make_interval(mins => power(3, least(attempts, 4))::int),
         last_error = left(coalesce(p_error, 'unknown'), 500)
   where id = p_id;
end; $$;

revoke all on function public.mark_email_sent(uuid, text, text) from public, anon, authenticated;
revoke all on function public.mark_email_failed(uuid, text) from public, anon, authenticated;
grant execute on function public.mark_email_sent(uuid, text, text) to service_role;
grant execute on function public.mark_email_failed(uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- notify_user also queues an email.
--
-- Patched rather than restated so it cannot drift from 0007. The mapping is
-- deliberately narrow: an in-app bell is cheap and a mail in someone's inbox is
-- not, so only the notification types worth interrupting someone for send one.
-- ---------------------------------------------------------------------------
create or replace function public.email_template_for(p_type public.notification_type, p_data jsonb)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_type = 'order' then 'order.update'
    when p_type = 'payment' then 'payment.update'
    when p_type = 'account' then 'account.update'
    when p_type = 'shop' then 'shop.update'
    -- 'product', 'promotion' and 'review' stay in-app only. A price-drop alert
    -- is useful in a bell and is spam in an inbox.
    else null
  end;
$$;

grant execute on function public.email_template_for(public.notification_type, jsonb) to service_role;

do $$
declare v_src text;
begin
  select pg_get_functiondef(p.oid) into v_src
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'notify_user';

  v_src := replace(
    v_src,
    '  insert into public.notifications (user_id, title, message, type, link, data)',
    '  -- Queue the matching email before writing the notification, so a single' || chr(10) ||
    '  -- statement either records both or neither.' || chr(10) ||
    '  if public.email_template_for(p_type, p_data) is not null then' || chr(10) ||
    '    perform public.enqueue_email(' || chr(10) ||
    '      p_user_id, public.email_template_for(p_type, p_data), p_title,' || chr(10) ||
    '      p_data || jsonb_build_object(''title'', p_title, ''message'', p_message, ''link'', p_link));' || chr(10) ||
    '  end if;' || chr(10) || chr(10) ||
    '  insert into public.notifications (user_id, title, message, type, link, data)');

  if v_src not like '%enqueue_email%' then
    raise exception 'notify_user no longer contains the expected insert; update migration 0030.';
  end if;

  execute v_src;
end $$;
