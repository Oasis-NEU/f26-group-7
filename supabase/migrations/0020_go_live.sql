-- 0020: Going live. The sample people are hidden from real people, and
-- a storage bucket holds copies of event photos (JamBase's terms ask a
-- public site to keep its own copies rather than load theirs).

-- ── Sample people ───────────────────────────────────────────────────────
-- supabase/sample_people.py makes them for trying the site and for the
-- security checks. Real people never see them: not in search, friend
-- suggestions, or when reading profiles. They still see each other (so
-- the checks work), and admins see everyone.
alter table public.profiles add column is_sample boolean not null default false;

update public.profiles set is_sample = true where username like 'sample\_%';

-- Whether the person asking may see sample people.
create function public.sees_samples()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles as p
    where p.id = (select auth.uid()) and (p.is_sample or p.role = 'admin')
  )
$$;

revoke execute on function public.sees_samples() from public;
grant execute on function public.sees_samples() to anon, authenticated;

drop policy "Anyone can read profiles" on public.profiles;
create policy "Anyone can read profiles, but only some see sample people"
  on public.profiles for select
  to anon, authenticated
  using (not is_sample or (select public.sees_samples()));

-- The same as in 0015, leaving out sample people for everyone else.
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
        and (not p.is_sample or public.sees_samples())
    )
  select *
  from scored
  where mutual_friends > 0 or shared_events > 0 or same_school
  order by mutual_friends desc, shared_events desc, same_school desc, username
  limit 10
$$;

create or replace function public.search_people(words text default '', school text default '')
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
    and (not p.is_sample or public.sees_samples())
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

-- ── Event photos ────────────────────────────────────────────────────────
-- Public to read (they're on event cards). Only the engine writes, with
-- the secret key, which isn't limited by these rules; nobody else can.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'event-images', 'event-images', true, 5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
);

-- ── Log ─────────────────────────────────────────────────────────────────
insert into public.schema_migrations (version, name)
values ('0020', 'go_live');
