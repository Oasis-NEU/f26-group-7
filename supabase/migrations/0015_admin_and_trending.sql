-- 0015: Blocking, reports, the admin page's data (engine runs, every
-- event), trending, and people search that respects blocks.

-- ── Blocking ────────────────────────────────────────────────────────────
-- Blocking someone ends any friendship or request between you, stops
-- requests and one-to-one messages either way, hides your RSVPs from them
-- (whatever your privacy setting), and hides each of you from the other's
-- search and suggestions. It's silent: only you can see your blocks.
create table public.blocks (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint blocks_not_yourself_check check (blocker_id <> blocked_id)
);

create index blocks_blocked_idx on public.blocks (blocked_id);

alter table public.blocks enable row level security;

revoke all on public.blocks from anon, authenticated;
grant select, delete on public.blocks to authenticated;
grant insert (blocker_id, blocked_id) on public.blocks to authenticated;

create policy "People can see who they blocked"
  on public.blocks for select
  to authenticated
  using (blocker_id = (select auth.uid()));

create policy "People can block others"
  on public.blocks for insert
  to authenticated
  with check (blocker_id = (select auth.uid()));

create policy "People can unblock"
  on public.blocks for delete
  to authenticated
  using (blocker_id = (select auth.uid()));

-- Whether either of two people has blocked the other. Only used inside the
-- database, so nobody can ask about two strangers.
create function public.is_blocked(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocks as x
    where (x.blocker_id = a and x.blocked_id = b)
       or (x.blocker_id = b and x.blocked_id = a)
  )
$$;

-- Blocking ends any friendship or request between the two.
create function public.after_block()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.friendships
    where (requester_id = new.blocker_id and addressee_id = new.blocked_id)
       or (requester_id = new.blocked_id and addressee_id = new.blocker_id);
  return null;
end;
$$;

create trigger blocks_after_insert
  after insert on public.blocks
  for each row execute function public.after_block();

-- Whether the person asking may send `other` a friend request: not if
-- either has blocked the other. (Says nothing about anyone else.)
create function public.can_request(other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not public.is_blocked((select auth.uid()), other)
$$;

drop policy "People can send requests as themselves" on public.friendships;

create policy "People can send requests as themselves"
  on public.friendships for insert
  to authenticated
  with check (
    requester_id = (select auth.uid())
    and status = 'pending'
    and public.can_request(addressee_id)
  );

-- The rules from 0010, 0013 and 0014, now also checking blocks.
create or replace function public.can_see_rsvps(owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select auth.uid()) is null then false
    when owner = (select auth.uid()) then true
    when public.is_blocked((select auth.uid()), owner) then false
    else coalesce((
      select p.privacy = 'everyone'
          or (p.privacy = 'friends'
              and public.are_friends((select auth.uid()), owner))
      from public.profiles as p
      where p.id = owner
    ), false)
  end
$$;

create or replace function public.rsvps_visible(owner uuid, viewer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when viewer is null then false
    when owner = viewer then true
    when public.is_blocked(owner, viewer) then false
    else coalesce((
      select p.privacy = 'everyone'
          or (p.privacy = 'friends' and public.are_friends(viewer, owner))
      from public.profiles as p
      where p.id = owner
    ), false)
  end
$$;

create or replace function public.can_post(conversation bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_member(conversation)
     and (
       exists (
         select 1 from public.conversations as c
         where c.id = conversation and c.kind in ('group', 'plan')
       )
       or exists (
         select 1 from public.conversation_members as m
         where m.conversation_id = conversation
           and m.user_id <> (select auth.uid())
           and public.are_friends((select auth.uid()), m.user_id)
           and not public.is_blocked((select auth.uid()), m.user_id)
       )
     )
$$;

create or replace function public.friend_suggestions()
returns table (
  id uuid,
  username text,
  display_name text,
  avatar_url text,
  school text,
  mutual_friends integer,
  shared_events integer,
  same_school boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with
    me as (
      select p.id, p.school
      from public.profiles as p
      where p.id = (select auth.uid())
    ),
    -- Everyone I'm friends with, or have a request with either way.
    linked as (
      select case when f.requester_id = me.id then f.addressee_id
                  else f.requester_id end as id,
             f.status
      from public.friendships as f, me
      where me.id in (f.requester_id, f.addressee_id)
    ),
    my_friends as (
      select id from linked where status = 'accepted'
    ),
    -- Friends of my friends, and how many friends we share.
    mutual as (
      select case when f.requester_id = mf.id then f.addressee_id
                  else f.requester_id end as id,
             count(*) as n
      from public.friendships as f
      join my_friends as mf on mf.id in (f.requester_id, f.addressee_id)
      where f.status = 'accepted'
      group by 1
    ),
    my_events as (
      select r.event_id
      from public.rsvps as r
      join public.events as e on e.id = r.event_id
      join me on me.id = r.user_id
      where coalesce(e.change_new_start, e.start_at) > now()
    ),
    shared as (
      select r.user_id as id, count(distinct r.event_id) as n
      from public.rsvps as r
      join my_events as m on m.event_id = r.event_id
      where public.can_see_rsvps(r.user_id)
      group by 1
    ),
    scored as (
      select p.id, p.username, p.display_name, p.avatar_url, p.school,
             coalesce(mutual.n, 0)::integer as mutual_friends,
             coalesce(shared.n, 0)::integer as shared_events,
             coalesce(p.school = me.school
                      and p.school not in ('Other', 'Not a student'),
                      false) as same_school
      from public.profiles as p
      cross join me
      left join mutual on mutual.id = p.id
      left join shared on shared.id = p.id
      where p.id <> me.id
        and p.username is not null
        and p.onboarded_at is not null
        and p.id not in (select linked.id from linked)
        and not public.is_blocked(me.id, p.id)
    )
  select *
  from scored
  where mutual_friends > 0 or shared_events > 0 or same_school
  order by mutual_friends desc, shared_events desc, same_school desc, username
  limit 10
$$;

-- People search (the Friends page), leaving out you, people who haven't
-- picked a username, and anyone you've blocked or who blocked you. Words
-- (already cleaned by the site) match usernames and names at every
-- school; otherwise `school` lists a school, or everyone. At most 20.
create function public.search_people(words text default '', school text default '')
returns table (
  id uuid,
  username text,
  display_name text,
  avatar_url text,
  bio text,
  school text,
  favorite_niches text[]
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.username, p.display_name, p.avatar_url, p.bio, p.school,
         p.favorite_niches
  from public.profiles as p
  where (select auth.uid()) is not null
    and p.id <> (select auth.uid())
    and p.username is not null
    and not public.is_blocked((select auth.uid()), p.id)
    and (
      case
        when char_length(btrim(words)) >= 2 then
          p.username ilike '%' || replace(btrim(words), '_', '\_') || '%'
          or p.display_name ilike '%' || replace(btrim(words), '_', '\_') || '%'
        when coalesce(search_people.school, '') <> ''
          then p.school = search_people.school
        else true
      end
    )
  order by p.username
  limit 20
$$;

-- ── Admins ──────────────────────────────────────────────────────────────
-- Whether the person asking is an admin (profiles.role, set only in the
-- dashboard). Says nothing about anyone else.
create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles as p
    where p.id = (select auth.uid()) and p.role = 'admin'
  )
$$;

-- Admins can read every event, including ones waiting for approval and
-- ones taken down.
create policy "Admins can read every event"
  on public.events for select
  to authenticated
  using (public.is_admin());

-- ── Engine runs ─────────────────────────────────────────────────────────
-- One row per source per run of the engine (engine/run.py writes them with
-- the secret key), so /admin can show how it's doing. Admins only.
create table public.engine_runs (
  id bigint generated always as identity primary key,
  source text not null,
  started_at timestamptz not null,
  finished_at timestamptz not null default now(),
  dry_run boolean not null default false,
  fetched integer not null default 0,
  kept integer not null default 0,
  added integer not null default 0,
  updated integer not null default 0,
  changes jsonb not null default '[]'::jsonb,
  skipped jsonb not null default '{}'::jsonb,
  error text,
  not_set_up text
);

create index engine_runs_source_idx on public.engine_runs (source, started_at desc);

alter table public.engine_runs enable row level security;

revoke all on public.engine_runs from anon, authenticated;
grant select on public.engine_runs to authenticated;

create policy "Admins can read engine runs"
  on public.engine_runs for select
  to authenticated
  using (public.is_admin());

-- ── Reports ─────────────────────────────────────────────────────────────
-- Anyone logged in can report an event, a person, or a message they can
-- see. The person reported never sees it; reporters see their own reports
-- and admins see all of them.
create table public.reports (
  id bigint generated always as identity primary key,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  event_id bigint references public.events (id) on delete cascade,
  person_id uuid references auth.users (id) on delete cascade,
  message_id bigint references public.messages (id) on delete cascade,
  -- A reported message's words, kept so admins (who aren't in the chat)
  -- can read what was reported.
  message_body text,
  reason text not null,
  details text,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  handled_by uuid references auth.users (id) on delete set null,
  handled_at timestamptz,
  constraint reports_kind_check check (
    (kind = 'event' and event_id is not null and person_id is null and message_id is null)
    or (kind = 'person' and person_id is not null and event_id is null and message_id is null)
    or (kind = 'message' and message_id is not null and event_id is null and person_id is null)
  ),
  constraint reports_reason_check check (reason in (
    'spam', 'harassment', 'misleading', 'unsafe', 'other'
  )),
  constraint reports_details_check check (char_length(details) <= 500),
  constraint reports_status_check check (status in ('open', 'dismissed', 'actioned'))
);

create index reports_status_idx on public.reports (status, created_at desc);

alter table public.reports enable row level security;

revoke all on public.reports from anon, authenticated;
grant select on public.reports to authenticated;
grant insert (reporter_id, kind, event_id, person_id, message_id, reason, details)
  on public.reports to authenticated;

create policy "People can read their own reports, and admins all"
  on public.reports for select
  to authenticated
  using (reporter_id = (select auth.uid()) or public.is_admin());

-- Reporting only things you can see (the subqueries use your own
-- permissions): a published event, someone else, a message in your chat.
create policy "People can report what they can see"
  on public.reports for insert
  to authenticated
  with check (
    reporter_id = (select auth.uid())
    and (
      (kind = 'event' and exists (select 1 from public.events as e where e.id = reports.event_id))
      or (kind = 'person' and person_id <> (select auth.uid()))
      or (kind = 'message' and exists (select 1 from public.messages as m where m.id = reports.message_id))
    )
  );

-- Keeps a copy of a reported message's words for admins.
create function public.before_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind = 'message' then
    select m.body into new.message_body
      from public.messages as m where m.id = new.message_id;
  end if;
  return new;
end;
$$;

create trigger reports_before_insert
  before insert on public.reports
  for each row execute function public.before_report();

-- An admin dismisses a report, or takes down the event it's about.
create function public.handle_report(report bigint, action text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  reported bigint;
begin
  if not public.is_admin() then
    raise exception 'Only admins can handle reports.' using errcode = '42501';
  end if;
  if action not in ('dismiss', 'take_down') then
    raise exception 'Choose dismiss or take_down.' using errcode = '22023';
  end if;
  select r.event_id into reported from public.reports as r where r.id = report;
  if not found then
    raise exception 'No such report.' using errcode = 'P0002';
  end if;
  if action = 'take_down' then
    if reported is null then
      raise exception 'Only events can be taken down.' using errcode = '22023';
    end if;
    update public.events set status = 'rejected' where id = reported;
  end if;
  update public.reports
    set status = case action when 'dismiss' then 'dismissed' else 'actioned' end,
        handled_by = (select auth.uid()),
        handled_at = now()
    where id = report;
end;
$$;

-- ── Trending ────────────────────────────────────────────────────────────
-- Published events starting in the next `days` days (at most 30) that
-- people are into, most first (at most 30 events): the public going
-- count, plus Going/Interested RSVPs, saves and shares into chats in the
-- last week. Counts only, never who, so it can't reveal anyone's plans.
create function public.trending_events(days integer default 7)
returns table (
  event_id bigint,
  going integer,
  recent_rsvps integer,
  recent_saves integer,
  recent_shares integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select counted.*
  from (
    select e.id as event_id,
           e.going,
           (select count(*)::integer from public.rsvps as r
            where r.event_id = e.id and r.created_at > now() - interval '7 days')
             as recent_rsvps,
           (select count(*)::integer from public.saves as s
            where s.event_id = e.id and s.created_at > now() - interval '7 days')
             as recent_saves,
           (select count(*)::integer from public.messages as m
            where m.event_id = e.id and m.created_at > now() - interval '7 days')
             as recent_shares
    from public.events as e
    where e.status = 'published'
      and e.kind = 'event'
      and coalesce(e.change_type, '') not in ('cancelled', 'postponed')
      and coalesce(e.change_new_start, e.start_at) > now()
      and coalesce(e.change_new_start, e.start_at)
          < now() + make_interval(days => least(greatest(days, 1), 30))
  ) as counted
  where counted.going + counted.recent_rsvps + counted.recent_saves
        + counted.recent_shares > 0
  order by counted.going + 2 * counted.recent_rsvps + counted.recent_saves
           + 2 * counted.recent_shares desc,
           counted.event_id
  limit 30
$$;

-- ── Who can call what ───────────────────────────────────────────────────
revoke execute on function
  public.is_blocked(uuid, uuid),
  public.after_block(),
  public.before_report()
  from public, anon, authenticated;
revoke execute on function
  public.can_request(uuid),
  public.search_people(text, text),
  public.is_admin(),
  public.handle_report(bigint, text)
  from public, anon;
grant execute on function
  public.can_request(uuid),
  public.search_people(text, text),
  public.is_admin(),
  public.handle_report(bigint, text)
  to authenticated;
grant execute on function public.trending_events(integer) to anon, authenticated;

-- ── Log ─────────────────────────────────────────────────────────────────
insert into public.schema_migrations (version, name)
values ('0015', 'admin_and_trending');
