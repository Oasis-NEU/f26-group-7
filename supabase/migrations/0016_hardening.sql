-- 0016: Rate limits against spam, indexes for the lookups the site and
-- the database's own cleanup run most, and deleting your own account.

-- ── Rate limits ─────────────────────────────────────────────────────────
-- Before a row is added: if the person adding it already added `most` in
-- the last `span`, it's refused with code ES429 and "Slow down: ...".
-- The trigger's arguments are the column naming who added it, the most
-- allowed, the time span, and what to call the rows in the message. The
-- engine and scripts (the secret key, with no logged-in person) aren't
-- limited.
create function public.rate_limit()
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

revoke execute on function public.rate_limit() from public, anon, authenticated;

create trigger messages_rate_limit
  before insert on public.messages
  for each row execute function public.rate_limit(
    'sender_id', '20', '1 minute', 'messages', 'a minute');

create trigger friendships_rate_limit
  before insert on public.friendships
  for each row execute function public.rate_limit(
    'requester_id', '30', '1 day', 'friend requests', 'a day');

create trigger reports_rate_limit
  before insert on public.reports
  for each row execute function public.rate_limit(
    'reporter_id', '20', '1 day', 'reports', 'a day');

create trigger events_rate_limit
  before insert on public.events
  for each row execute function public.rate_limit(
    'submitted_by', '5', '1 day', 'posted events', 'a day');

-- ── Indexes ─────────────────────────────────────────────────────────────
-- Lookups by event (trending counts, friends going, plans for an event).
create index rsvps_event_idx on public.rsvps (event_id);
create index saves_event_idx on public.saves (event_id);
create index messages_event_idx on public.messages (event_id);
create index conversations_event_idx on public.conversations (event_id);

-- Lookups by person (the rate limits above, your posts).
create index messages_sender_idx on public.messages (sender_id, created_at);
create index events_submitted_by_idx on public.events (submitted_by);
create index reports_reporter_idx on public.reports (reporter_id, created_at);

-- Every other link between tables, so deleting an event, a chat, a poll
-- or an account doesn't scan whole tables to find what goes with it.
create index conversations_created_by_idx on public.conversations (created_by);
create index messages_poll_idx on public.messages (poll_id);
create index polls_conversation_idx on public.polls (conversation_id);
create index polls_created_by_idx on public.polls (created_by);
create index poll_votes_user_idx on public.poll_votes (user_id);
create index poll_votes_option_idx on public.poll_votes (option_id, poll_id);
create index notifications_actor_idx on public.notifications (actor_id);
create index notifications_event_idx on public.notifications (event_id);
create index notifications_conversation_idx on public.notifications (conversation_id);
create index reports_event_idx on public.reports (event_id);
create index reports_person_idx on public.reports (person_id);
create index reports_message_idx on public.reports (message_id);
create index reports_handled_by_idx on public.reports (handled_by);

-- ── Deleting your account ───────────────────────────────────────────────
-- Settings → Delete account. Deletes the person asking: their account,
-- and with it (the tables point at it) their profile, RSVPs, saves,
-- friendships, chat memberships, messages, votes, notifications, blocks
-- and reports. Events they posted that were never published go too;
-- published ones stay, with no poster. (The site removes their photo
-- first, through storage.)
create function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'Log in first.' using errcode = '42501';
  end if;
  delete from public.events where submitted_by = me and status <> 'published';
  delete from auth.users where id = me;
end;
$$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ── From Supabase's advisors ────────────────────────────────────────────
-- Trigger functions only run as triggers; nobody should call them.
revoke execute on function public.handle_new_user(), public.update_going()
  from public, anon, authenticated;

-- The same rules as before, written so auth.uid() is worked out once per
-- query instead of once per row.
alter policy "Users can update their own profile" on public.profiles
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);
alter policy "Users can RSVP for themselves" on public.rsvps
  with check ((select auth.uid()) = user_id);
alter policy "Users can cancel their own RSVPs" on public.rsvps
  using ((select auth.uid()) = user_id);
alter policy "Users can change their own RSVPs" on public.rsvps
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
alter policy "Users can read their own saves" on public.saves
  using ((select auth.uid()) = user_id);
alter policy "Users can save events for themselves" on public.saves
  with check ((select auth.uid()) = user_id);
alter policy "Users can unsave their own saves" on public.saves
  using ((select auth.uid()) = user_id);

-- One reading rule per table and role instead of several (each extra one
-- runs on every row). Who can read what doesn't change.
drop policy "Users can read their own RSVPs" on public.rsvps;
drop policy "People can read RSVPs their owners share with them" on public.rsvps;
create policy "People can read their own RSVPs, and ones shared with them"
  on public.rsvps for select
  to authenticated
  using (user_id = (select auth.uid()) or public.can_see_rsvps(user_id));

drop policy "Anyone can read published events" on public.events;
drop policy "People can see the events they posted" on public.events;
drop policy "Admins can read every event" on public.events;
create policy "Visitors can read published events"
  on public.events for select
  to anon
  using (status = 'published');
create policy "People can read published events, their own posts, and admins everything"
  on public.events for select
  to authenticated
  using (
    status = 'published'
    or submitted_by = (select auth.uid())
    or (select public.is_admin())
  );

-- A second copy of the (source, source_id) rule, made by hand in the
-- dashboard before migrations existed. events_source_unique (0004) stays.
-- (Whichever kind it is, one of these removes it.)
alter table public.events drop constraint if exists events_source_key;
drop index if exists public.events_source_key;

-- ── Log ─────────────────────────────────────────────────────────────────
insert into public.schema_migrations (version, name)
values ('0016', 'hardening');
