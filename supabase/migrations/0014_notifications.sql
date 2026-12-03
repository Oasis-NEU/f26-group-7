-- 0014: Notifications, reminders, and events people post for approval.
--
-- Notifications are made by the database (triggers and a scheduled job),
-- never by the website, so they can't be faked or missed. People can only
-- read their own, mark their own read, and switch kinds off in Settings:
--
--   friend_request   someone asked to be your friend
--   friend_accepted  someone accepted your request
--   added_to_chat    a friend added you to a group, or invited you to a plan
--   event_changed    an event you're into was delayed, moved, cancelled...
--   friend_going     a friend is going to an event you're into
--   reminder         24 hours and 2 hours before an event you're going to
--   event_reviewed   an event you posted was approved, or not
--
-- "Into an event" means Going, Interested, or saved. New messages aren't
-- notifications: the Messages badge already counts them.

-- ── Settings ────────────────────────────────────────────────────────────
-- Which kinds you want. A kind set to false is off; anything else is on.
-- Private like home stop: read through my_profile(), changed only by you.
alter table public.profiles
  add column notification_prefs jsonb not null default '{}'::jsonb;

grant update (notification_prefs) on public.profiles to authenticated;

-- ── Notifications ───────────────────────────────────────────────────────
create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  -- Who caused it (a friend), if anyone.
  actor_id uuid references auth.users (id) on delete cascade,
  event_id bigint references public.events (id) on delete cascade,
  conversation_id bigint references public.conversations (id) on delete cascade,
  -- More about it: the change, "24h" or "2h", "published" or "rejected".
  detail text,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint notifications_kind_check check (kind in (
    'friend_request', 'friend_accepted', 'added_to_chat', 'event_changed',
    'friend_going', 'reminder', 'event_reviewed'
  ))
);

create index notifications_user_idx
  on public.notifications (user_id, created_at desc);

-- Each reminder, each change to an event, and each friend going to an
-- event reaches a person once, however often the trigger or job runs.
create unique index notifications_once_idx
  on public.notifications (user_id, kind, event_id, detail)
  where kind in ('reminder', 'event_changed', 'friend_going');

alter table public.notifications enable row level security;

revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

create policy "People can read their own notifications"
  on public.notifications for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "People can mark their own notifications read"
  on public.notifications for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- New notifications show up live (the rules above apply).
alter publication supabase_realtime add table public.notifications;

-- ── Helpers (used only inside the database) ─────────────────────────────
-- Whether someone wants this kind of notification.
create function public.wants(person uuid, kind text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select (p.notification_prefs -> kind) is distinct from 'false'::jsonb
    from public.profiles as p
    where p.id = person
  ), true)
$$;

-- can_see_rsvps() from 0010, for any viewer rather than the person asking.
create function public.rsvps_visible(owner uuid, viewer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when viewer is null then false
    when owner = viewer then true
    else coalesce((
      select p.privacy = 'everyone'
          or (p.privacy = 'friends' and public.are_friends(viewer, owner))
      from public.profiles as p
      where p.id = owner
    ), false)
  end
$$;

-- Adds a notification, unless it's about the person's own action, they've
-- switched that kind off, or they already have this one.
create function public.notify(
  person uuid,
  kind text,
  actor uuid default null,
  event bigint default null,
  conversation bigint default null,
  detail text default null
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications
    (user_id, kind, actor_id, event_id, conversation_id, detail)
  select person, kind, actor, event, conversation, detail
  where person is not null
    and person is distinct from actor
    and public.wants(person, kind)
  on conflict do nothing
$$;

-- ── Triggers ────────────────────────────────────────────────────────────
create function public.notify_friendships()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    perform public.notify(new.addressee_id, 'friend_request', new.requester_id);
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    perform public.notify(new.requester_id, 'friend_accepted', new.addressee_id);
  end if;
  return null;
end;
$$;

create trigger friendships_notify
  after insert or update of status on public.friendships
  for each row execute function public.notify_friendships();

-- Being added to a group or plan by someone else. (One-to-one chats are
-- made for both people at once, so they don't notify.)
create function public.notify_added_to_chat()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  adder uuid := (select auth.uid());
  chat_kind text;
begin
  select c.kind into chat_kind
    from public.conversations as c
    where c.id = new.conversation_id;
  if chat_kind in ('group', 'plan') and adder is not null then
    perform public.notify(new.user_id, 'added_to_chat', adder, null,
                          new.conversation_id, chat_kind);
  end if;
  return null;
end;
$$;

create trigger conversation_members_notify
  after insert on public.conversation_members
  for each row execute function public.notify_added_to_chat();

-- An event's plans changed (the engine sets these). Everyone into it hears
-- once per change; re-saving the same change notifies no one.
create function public.notify_event_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.change_type is null
     or (new.change_type is not distinct from old.change_type
         and new.change_new_start is not distinct from old.change_new_start
         and new.change_new_venue is not distinct from old.change_new_venue) then
    return null;
  end if;
  perform public.notify(
    people.user_id, 'event_changed', null, new.id, null,
    new.change_type || ':' || coalesce(new.change_new_start::text, '')
      || ':' || coalesce(new.change_new_venue, '')
  )
  from (
    select r.user_id from public.rsvps as r where r.event_id = new.id
    union
    select s.user_id from public.saves as s where s.event_id = new.id
  ) as people;
  return null;
end;
$$;

create trigger events_notify_changed
  after update of change_type, change_new_start, change_new_venue
  on public.events
  for each row execute function public.notify_event_changed();

-- An event someone posted was approved or not.
create function public.notify_event_reviewed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'pending' and new.status in ('published', 'rejected') then
    perform public.notify(new.submitted_by, 'event_reviewed', null, new.id,
                          null, new.status);
  end if;
  return null;
end;
$$;

create trigger events_notify_reviewed
  after update of status on public.events
  for each row execute function public.notify_event_reviewed();

-- A friend started going to an event you're into, if their privacy lets
-- you see their RSVPs.
create function public.notify_friend_going()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status <> 'going' or (tg_op = 'UPDATE' and old.status = 'going') then
    return null;
  end if;
  perform public.notify(people.user_id, 'friend_going', new.user_id,
                        new.event_id, null, new.user_id::text)
  from (
    select r.user_id from public.rsvps as r
    where r.event_id = new.event_id and r.user_id <> new.user_id
    union
    select s.user_id from public.saves as s
    where s.event_id = new.event_id and s.user_id <> new.user_id
  ) as people
  where public.are_friends(people.user_id, new.user_id)
    and public.rsvps_visible(new.user_id, people.user_id);
  return null;
end;
$$;

create trigger rsvps_notify_friends
  after insert or update of status on public.rsvps
  for each row execute function public.notify_friend_going();

-- ── Reminders ───────────────────────────────────────────────────────────
-- For events you're going to: one reminder within 24 hours of the start
-- (if it's more than 2 hours away) and one within 2 hours. Uses the new
-- time if the event moved; skips cancelled and postponed events. Runs
-- every 15 minutes (below). Returns how many it sent.
create function public.send_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  sent integer;
begin
  insert into public.notifications (user_id, kind, event_id, detail)
  select r.user_id, 'reminder', e.id,
         case when coalesce(e.change_new_start, e.start_at)
                   <= now() + interval '2 hours' then '2h' else '24h' end
  from public.rsvps as r
  join public.events as e on e.id = r.event_id
  where r.status = 'going'
    and e.status = 'published'
    and e.kind = 'event'
    and coalesce(e.change_type, '') not in ('cancelled', 'postponed')
    and coalesce(e.change_new_start, e.start_at) > now()
    and coalesce(e.change_new_start, e.start_at) <= now() + interval '24 hours'
    and public.wants(r.user_id, 'reminder')
  on conflict do nothing;
  get diagnostics sent = row_count;
  return sent;
end;
$$;

-- pg_cron is Postgres's built-in scheduler, enabled the way Supabase's
-- documentation shows.
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

select cron.schedule('espial-reminders', '*/15 * * * *',
                     'select public.send_reminders()');

-- ── Events people post ──────────────────────────────────────────────────
-- Logged-in people can post an event, only as themselves, waiting for
-- approval, and only these columns (not going, kind, changes...). They can
-- see their own posts; everyone else sees them once they're published.
revoke insert on public.events from anon, authenticated;
grant insert (
  title, niche, description, neighborhood, venue, address, stop, line,
  walk_minutes, start_at, ends_at, price_min, price_max, is_free,
  adults_only, lat, lng, status, submitted_by, source
) on public.events to authenticated;

create policy "People can post events for approval"
  on public.events for insert
  to authenticated
  with check (
    submitted_by = (select auth.uid())
    and status = 'pending'
    and source = 'user'
  );

create policy "People can see the events they posted"
  on public.events for select
  to authenticated
  using (submitted_by = (select auth.uid()));

-- Approves ('published') or turns down ('rejected') an event waiting for
-- review. Admins only (profiles.role = 'admin', set in the dashboard).
create function public.review_event(event bigint, decision text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles as p
    where p.id = (select auth.uid()) and p.role = 'admin'
  ) then
    raise exception 'Only admins can review events.' using errcode = '42501';
  end if;
  if decision not in ('published', 'rejected') then
    raise exception 'Choose published or rejected.' using errcode = '22023';
  end if;
  update public.events set status = decision
    where id = event and status = 'pending';
  if not found then
    raise exception 'That event isn''t waiting for review.' using errcode = '22023';
  end if;
end;
$$;

-- Search only ever shows published events. (People can now see their own
-- pending posts, which would otherwise show up in their own searches.)
create or replace function public.search_events(
  q text default null,
  starts_after timestamptz default null,
  starts_before timestamptz default null,
  niches text[] default null,
  near_lat double precision default null,
  near_lng double precision default null,
  within_m double precision default null,
  free_only boolean default false,
  max_price numeric default null
)
returns setof public.events
language sql
stable
set search_path = ''
as $$
  select e.*
  from public.events as e,
       (select public.prefix_query(q) as words) as typed
  where e.status = 'published'
    and (typed.words is null
         or numnode(typed.words) = 0  -- only words like "the"
         or e.search @@ typed.words)
    and (starts_after is null
         or e.start_at >= starts_after
         or (e.kind = 'exhibition' and e.ends_at > starts_after))
    and (starts_before is null or e.start_at < starts_before)
    and (niches is null or cardinality(niches) = 0 or e.niche = any (niches))
    and (not free_only or e.is_free)
    and (max_price is null or e.is_free or e.price_min <= max_price)
    and (within_m is null or near_lat is null or near_lng is null
         or (e.lat is not null
             and public.distance_m(near_lat, near_lng, e.lat, e.lng) <= within_m))
  order by e.start_at
$$;

-- ── Who can call what ───────────────────────────────────────────────────
revoke execute on function
  public.wants(uuid, text),
  public.rsvps_visible(uuid, uuid),
  public.notify(uuid, text, uuid, bigint, bigint, text),
  public.notify_friendships(),
  public.notify_added_to_chat(),
  public.notify_event_changed(),
  public.notify_event_reviewed(),
  public.notify_friend_going(),
  public.send_reminders()
  from public, anon, authenticated;
revoke execute on function public.review_event(bigint, text) from public, anon;
grant execute on function public.review_event(bigint, text) to authenticated;

-- ── Log ─────────────────────────────────────────────────────────────────
insert into public.schema_migrations (version, name)
values ('0014', 'notifications');
