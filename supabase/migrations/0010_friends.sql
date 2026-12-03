-- 0010: Friends, and privacy for the events you're going to.
--
-- People send friend requests; the person asked accepts or declines.
-- Declining, cancelling and unfriending all delete the row. The privacy
-- setting from 0005 now decides who can read your RSVPs (Going and
-- Interested):
--
--   everyone  anyone who's logged in
--   friends   your friends (the default)
--   only_me   nobody else
--
-- Saved events stay private to you, always. Friend lists are private too:
-- you see your own requests and friends, nobody else's.

-- ── Friendships ─────────────────────────────────────────────────────────
create table public.friendships (
  requester_id uuid not null references auth.users (id) on delete cascade,
  addressee_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  primary key (requester_id, addressee_id),
  constraint friendships_not_yourself_check
    check (requester_id <> addressee_id),
  constraint friendships_status_check
    check (status in ('pending', 'accepted'))
);

-- One request per pair of people, whichever of the two sent it.
create unique index friendships_pair_idx on public.friendships (
  least(requester_id, addressee_id),
  greatest(requester_id, addressee_id)
);

-- Finding the requests sent to someone quickly.
create index friendships_addressee_idx on public.friendships (addressee_id);

alter table public.friendships enable row level security;

-- Logged-out visitors can't touch it. Logged-in people can only send a
-- request (who to), change its status, read and delete, all limited to
-- their own rows by the rules below.
revoke all on public.friendships from anon, authenticated;
grant select, delete on public.friendships to authenticated;
grant insert (requester_id, addressee_id) on public.friendships to authenticated;
grant update (status) on public.friendships to authenticated;

create policy "People can see their own requests and friendships"
  on public.friendships for select
  to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id));

create policy "People can send requests as themselves"
  on public.friendships for insert
  to authenticated
  with check (requester_id = (select auth.uid()) and status = 'pending');

create policy "People can accept requests sent to them"
  on public.friendships for update
  to authenticated
  using (addressee_id = (select auth.uid()))
  with check (addressee_id = (select auth.uid()) and status = 'accepted');

create policy "Either person can decline, cancel or unfriend"
  on public.friendships for delete
  to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id));

-- ── Helpers ─────────────────────────────────────────────────────────────
-- These run with the database's own permissions (security definer), so
-- they can read friendships and the private privacy setting. They only
-- ever answer yes or no.

-- Whether two people are friends. Only used inside the rules below, never
-- by the website, so nobody can ask about two strangers.
create function public.are_friends(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.friendships as f
    where f.status = 'accepted'
      and ((f.requester_id = a and f.addressee_id = b)
           or (f.requester_id = b and f.addressee_id = a))
  )
$$;

revoke execute on function public.are_friends(uuid, uuid) from public, anon, authenticated;

-- Whether the person asking may see `owner`'s RSVPs, by owner's privacy.
create function public.can_see_rsvps(owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select auth.uid()) is null then false
    when owner = (select auth.uid()) then true
    else coalesce((
      select p.privacy = 'everyone'
          or (p.privacy = 'friends'
              and public.are_friends((select auth.uid()), owner))
      from public.profiles as p
      where p.id = owner
    ), false)
  end
$$;

revoke execute on function public.can_see_rsvps(uuid) from public, anon;
grant execute on function public.can_see_rsvps(uuid) to authenticated;

-- ── Who can read RSVPs ──────────────────────────────────────────────────
-- Before: only your own. Now also other people's, when their privacy
-- setting lets you. ("Users can read their own RSVPs" from 0002 stays.)
create policy "People can read RSVPs their owners share with them"
  on public.rsvps for select
  to authenticated
  using (public.can_see_rsvps(user_id));

-- ── People you might know ───────────────────────────────────────────────
-- Up to 10 people, best first, with why: friends in common, upcoming
-- events you're both going to or interested in (only counting events
-- their privacy lets you see), and the same school. Leaves out you,
-- people you're already friends with or have a request with, and people
-- who haven't finished onboarding.
create function public.friend_suggestions()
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
    )
  select *
  from scored
  where mutual_friends > 0 or shared_events > 0 or same_school
  order by mutual_friends desc, shared_events desc, same_school desc, username
  limit 10
$$;

revoke execute on function public.friend_suggestions() from public, anon;
grant execute on function public.friend_suggestions() to authenticated;

-- ── Log ─────────────────────────────────────────────────────────────────
insert into public.schema_migrations (version, name)
values ('0010', 'friends');
