-- 0019: Suspending accounts, admins acting on reported messages and
-- people, friend requests that can't be spammed, and limits the database
-- itself enforces (not just the website's forms).

-- ── Suspended accounts ──────────────────────────────────────────────────
-- Set by an admin (handle_report below, or the dashboard). A suspended
-- person can still log in and look around, but can't post events, send
-- messages or friend requests, start chats, file reports, or change their
-- profile. Unsuspend in the dashboard: set banned_at back to empty.
--
-- Nobody else can read it (it isn't in the public columns from 0005), and
-- nobody can change their own (it isn't in the update grant either).
-- my_profile() returns it, so the site can tell the person why.
alter table public.profiles add column banned_at timestamptz;

-- Whether the person asking is suspended.
create function public.is_suspended()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles as p
    where p.id = (select auth.uid()) and p.banned_at is not null
  )
$$;

revoke execute on function public.is_suspended() from public, anon;
grant execute on function public.is_suspended() to authenticated;

-- The rate limit from 0016 already runs before every new message, friend
-- request, report and posted event, so it refuses suspended people too.
-- (Otherwise unchanged.)
create or replace function public.rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  who_column text := tg_argv[0];
  most integer := tg_argv[1]::integer;
  span interval := tg_argv[2]::interval;
  what text := tg_argv[3];
  who uuid;
  recent integer;
begin
  if (select auth.uid()) is null then
    return new;
  end if;
  if public.is_suspended() then
    raise exception 'Your account is suspended.' using errcode = '42501';
  end if;
  execute format('select ($1).%I', who_column) using new into who;
  execute format(
    'select count(*) from %I.%I where %I = $1 and created_at > now() - $2',
    tg_table_schema, tg_table_name, who_column
  ) using who, span into recent;
  if recent >= most then
    raise exception 'Slow down: that''s more than % % in %.', most, what, tg_argv[4]
      using errcode = 'ES429';
  end if;
  return new;
end;
$$;

-- Starting chats: at most 30 a day, and not while suspended.
create trigger conversations_rate_limit
  before insert on public.conversations
  for each row execute function public.rate_limit(
    'created_by', '30', '1 day', 'new chats', 'a day');

-- A suspended person can't change their profile (name, photo, bio...).
create function public.profile_not_suspended()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) = old.id and old.banned_at is not null then
    raise exception 'Your account is suspended.' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke execute on function public.profile_not_suspended() from public, anon, authenticated;

create trigger profiles_not_suspended
  before update on public.profiles
  for each row execute function public.profile_not_suspended();

-- ── Friend requests ─────────────────────────────────────────────────────
-- 0016 counted the requests that still exist, so sending, cancelling and
-- sending again got around the limit (and notified each time). Now every
-- attempt is counted for a day, cancelled or not. Nobody can read this
-- table; it only holds when.
create table public.friend_request_attempts (
  requester_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index friend_request_attempts_idx
  on public.friend_request_attempts (requester_id, created_at);

alter table public.friend_request_attempts enable row level security;
revoke all on public.friend_request_attempts from anon, authenticated;

create function public.friend_request_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return new;
  end if;
  if public.is_suspended() then
    raise exception 'Your account is suspended.' using errcode = '42501';
  end if;
  delete from public.friend_request_attempts
    where requester_id = new.requester_id and created_at < now() - interval '1 day';
  if (
    select count(*) from public.friend_request_attempts
    where requester_id = new.requester_id
  ) >= 30 then
    raise exception 'Slow down: that''s more than 30 friend requests in a day.'
      using errcode = 'ES429';
  end if;
  insert into public.friend_request_attempts (requester_id) values (new.requester_id);
  return new;
end;
$$;

revoke execute on function public.friend_request_limit() from public, anon, authenticated;

drop trigger friendships_rate_limit on public.friendships;
create trigger friendships_rate_limit
  before insert on public.friendships
  for each row execute function public.friend_request_limit();

-- A request notifies the person at most once a day from the same sender,
-- however often it's cancelled and sent again. (Otherwise unchanged.)
create or replace function public.notify_friendships()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    if not exists (
      select 1 from public.notifications as n
      where n.user_id = new.addressee_id
        and n.kind = 'friend_request'
        and n.actor_id = new.requester_id
        and n.created_at > now() - interval '1 day'
    ) then
      perform public.notify(new.addressee_id, 'friend_request', new.requester_id);
    end if;
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    perform public.notify(new.requester_id, 'friend_accepted', new.addressee_id);
  end if;
  return null;
end;
$$;

-- ── Acting on reports ───────────────────────────────────────────────────
-- A reported message can now be deleted. Its report stays (with the copy
-- of its words from 0015), so the link to the message is cleared instead
-- of deleting the report along with it.
alter table public.reports drop constraint reports_message_id_fkey;
alter table public.reports
  add constraint reports_message_id_fkey foreign key (message_id)
  references public.messages (id) on delete set null;

alter table public.reports drop constraint reports_kind_check;
alter table public.reports add constraint reports_kind_check check (
  (kind = 'event' and event_id is not null and person_id is null and message_id is null)
  or (kind = 'person' and person_id is not null and event_id is null and message_id is null)
  -- message_id is cleared once the message is deleted.
  or (kind = 'message' and event_id is null and person_id is null)
);

-- Who sent a reported message, kept like its words, so an admin can still
-- suspend them after the message is gone.
alter table public.reports
  add column message_sender_id uuid references auth.users (id) on delete set null;

create index reports_message_sender_idx on public.reports (message_sender_id);

-- Message reports filed before this migration.
update public.reports as r
  set message_sender_id = m.sender_id
  from public.messages as m
  where r.kind = 'message' and m.id = r.message_id and r.message_sender_id is null;

create or replace function public.before_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind = 'message' then
    select m.body, m.sender_id into new.message_body, new.message_sender_id
      from public.messages as m where m.id = new.message_id;
  end if;
  return new;
end;
$$;

-- What an admin can do with a report:
--   dismiss          nothing wrong (any report)
--   take_down        hide the event (event reports)
--   delete_message   delete the message (message reports)
--   suspend          suspend the person, or the message's sender, and
--                    delete the message (person and message reports)
-- Every open report about the same thing is closed with it.
drop function public.handle_report(bigint, text);

create function public.handle_report(report bigint, action text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.reports;
  culprit uuid;
begin
  if not public.is_admin() then
    raise exception 'Only admins can handle reports.' using errcode = '42501';
  end if;
  select * into r from public.reports where id = report;
  if not found then
    raise exception 'No such report.' using errcode = 'P0002';
  end if;
  if not (
    action = 'dismiss'
    or (action = 'take_down' and r.kind = 'event')
    or (action = 'delete_message' and r.kind = 'message')
    or (action = 'suspend' and r.kind in ('person', 'message'))
  ) then
    raise exception 'A % report can''t be handled with %.', r.kind, action
      using errcode = '22023';
  end if;

  culprit := case r.kind when 'person' then r.person_id else r.message_sender_id end;
  if action = 'suspend' and culprit is null then
    raise exception 'That account no longer exists.' using errcode = 'P0002';
  end if;
  if action = 'suspend' and culprit = (select auth.uid()) then
    raise exception 'You can''t suspend yourself.' using errcode = '22023';
  end if;

  -- Close every open report about the same thing first (deleting the
  -- message below clears their links to it).
  update public.reports as o
    set status = case action when 'dismiss' then 'dismissed' else 'actioned' end,
        handled_by = (select auth.uid()),
        handled_at = now()
    where o.id = report
       or (o.status = 'open' and o.kind = r.kind and (
             (r.kind = 'event' and o.event_id = r.event_id)
          or (r.kind = 'person' and o.person_id = r.person_id)
          or (r.kind = 'message' and o.message_id = r.message_id)));

  if action = 'take_down' then
    update public.events set status = 'rejected' where id = r.event_id;
  end if;
  if action in ('delete_message', 'suspend') and r.message_id is not null then
    delete from public.messages where id = r.message_id;
  end if;
  if action = 'suspend' then
    update public.profiles set banned_at = coalesce(banned_at, now()) where id = culprit;
  end if;
end;
$$;

revoke execute on function public.handle_report(bigint, text) from public, anon;
grant execute on function public.handle_report(bigint, text) to authenticated;

-- ── Limits the database enforces ────────────────────────────────────────
-- Event links are ordinary web addresses (never javascript: or data:).
alter table public.events add constraint events_links_check check (
  (source_url is null or source_url ~* '^https?://')
  and (image_url is null or image_url ~* '^https?://')
);

-- Events people post keep to the form's limits, even sent straight to the
-- database. (Feeds' own descriptions can be longer.)
alter table public.events add constraint events_posted_lengths_check check (
  source is distinct from 'user'
  or (
    char_length(title) <= 120
    and char_length(coalesce(description, '')) <= 600
    and char_length(coalesce(venue, '')) <= 120
    and char_length(coalesce(address, '')) <= 200
  )
);

-- A profile photo is the person's own upload in the avatars bucket, never
-- a link to somewhere else (which could track who views it).
alter table public.profiles add constraint profiles_avatar_url_check check (
  avatar_url is null
  or avatar_url ~ (
    '^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/avatars/'
    || id::text || '/'
  )
);

-- ── Log ─────────────────────────────────────────────────────────────────
insert into public.schema_migrations (version, name)
values ('0019', 'account_safety');
