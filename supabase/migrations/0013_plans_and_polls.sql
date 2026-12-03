-- 0013: Plans (a group chat about one event, where everyone says In, Maybe
-- or Out) and polls in group and plan chats.
--
-- Like groups: only your friends can be invited, only members can see or
-- post, and members can add their friends or leave. Votes are one per
-- person per poll, and only the poll's maker can close it.

-- ── Plans: a kind of chat ───────────────────────────────────────────────
alter table public.conversations
  -- A plan's event. If the event is deleted, the plan's chat stays.
  add column event_id bigint references public.events (id) on delete set null,
  -- A plan's note: "Meet at Symphony at 6:45".
  add column note text,
  drop constraint conversations_kind_check,
  add constraint conversations_kind_check
    check (kind in ('direct', 'group', 'plan')),
  drop constraint conversations_shape_check,
  add constraint conversations_shape_check check (
    (kind = 'direct' and direct_key is not null and title is null
     and event_id is null)
    or (kind in ('group', 'plan') and direct_key is null
        and char_length(btrim(title)) between 1 and 60)
  ),
  add constraint conversations_note_check
    check (char_length(note) <= 300);

-- Each person's answer to a plan. Empty until they answer.
alter table public.conversation_members
  add column plan_answer text,
  add constraint conversation_members_plan_answer_check
    check (plan_answer in ('in', 'maybe', 'out'));

-- People can change their own answer (the rule "People can mark their own
-- chats read" from 0011 already limits updates to their own row).
grant update (plan_answer) on public.conversation_members to authenticated;

-- Plans work like groups: members can post, add friends, and leave.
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
       )
     )
$$;

create or replace function public.add_to_group(conversation bigint, person uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if not public.is_member(conversation)
     or not exists (select 1 from public.conversations as c
                    where c.id = conversation and c.kind in ('group', 'plan'))
     or not public.are_friends(me, person) then
    raise exception 'You can only add your friends to groups you''re in.'
      using errcode = '42501';
  end if;
  insert into public.conversation_members (conversation_id, user_id)
    values (conversation, person)
    on conflict do nothing;
end;
$$;

drop policy "People can leave groups" on public.conversation_members;

create policy "People can leave groups and plans"
  on public.conversation_members for delete
  to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.conversations as c
      where c.id = conversation_id and c.kind in ('group', 'plan')
    )
  );

-- A plan for a published event, with you and some of your friends. You're
-- In; the others haven't answered. It opens with your note, or "Who's in?",
-- and the event.
create function public.create_plan(event bigint, members uuid[], note text default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  person uuid;
  event_title text;
  chat bigint;
begin
  if me is null or coalesce(cardinality(members), 0) = 0 then
    raise exception 'Pick at least one friend.' using errcode = '22023';
  end if;
  select e.title into event_title
    from public.events as e
    where e.id = event and e.status = 'published';
  if event_title is null then
    raise exception 'That event isn''t available.' using errcode = '22023';
  end if;
  foreach person in array members loop
    if person = me or not public.are_friends(me, person) then
      raise exception 'You can only invite your friends.' using errcode = '42501';
    end if;
  end loop;

  insert into public.conversations (kind, title, event_id, note, created_by)
    values ('plan', left('Plan: ' || event_title, 60), event,
            nullif(btrim(note), ''), me)
    returning id into chat;
  insert into public.conversation_members (conversation_id, user_id, plan_answer)
    values (chat, me, 'in');
  -- Read up to just before the opening message, so it shows as unread.
  insert into public.conversation_members (conversation_id, user_id, last_read_at)
    select distinct chat, unnest(members), now() - interval '1 second';
  insert into public.messages (conversation_id, sender_id, body, event_id)
    values (chat, me, coalesce(nullif(btrim(note), ''), 'Who''s in?'), event);
  return chat;
end;
$$;

-- ── Polls ───────────────────────────────────────────────────────────────
create table public.polls (
  id bigint generated always as identity primary key,
  conversation_id bigint not null
    references public.conversations (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  question text not null,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint polls_question_check
    check (char_length(btrim(question)) between 1 and 200)
);

create table public.poll_options (
  id bigint generated always as identity primary key,
  poll_id bigint not null references public.polls (id) on delete cascade,
  label text not null,
  position smallint not null,
  constraint poll_options_label_check
    check (char_length(btrim(label)) between 1 and 80),
  unique (poll_id, position),
  -- Lets a vote require that its option belongs to its poll.
  unique (id, poll_id)
);

-- One row per person per poll. Taking a vote back empties option_id rather
-- than deleting the row: live updates don't apply the rules to deletions.
create table public.poll_votes (
  poll_id bigint not null references public.polls (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  option_id bigint,
  voted_at timestamptz not null default now(),
  primary key (poll_id, user_id),
  -- The option must be one of this poll's.
  foreign key (option_id, poll_id)
    references public.poll_options (id, poll_id) on delete cascade
);

-- A poll is posted as a message, so it sits in the chat in order. Only
-- create_poll() sets this (people can't, so no one can point a message at
-- a poll in someone else's chat).
alter table public.messages
  add column poll_id bigint references public.polls (id) on delete set null;

alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;

revoke all on public.polls, public.poll_options, public.poll_votes
  from anon, authenticated;
grant select on public.polls, public.poll_options, public.poll_votes
  to authenticated;
grant insert (poll_id, user_id, option_id) on public.poll_votes to authenticated;
grant update (option_id, voted_at) on public.poll_votes to authenticated;

-- Whether a poll is in a chat the person asking is in, and still open.
create function public.can_vote(poll bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.polls as p
    where p.id = poll
      and p.closed_at is null
      and public.is_member(p.conversation_id)
  )
$$;

revoke execute on function public.can_vote(bigint) from public, anon;
grant execute on function public.can_vote(bigint) to authenticated;

create policy "Members can see their chats' polls"
  on public.polls for select
  to authenticated
  using (public.is_member(conversation_id));

create policy "Members can see their chats' poll options"
  on public.poll_options for select
  to authenticated
  using (exists (
    select 1 from public.polls as p
    where p.id = poll_id and public.is_member(p.conversation_id)
  ));

create policy "Members can see their chats' votes"
  on public.poll_votes for select
  to authenticated
  using (exists (
    select 1 from public.polls as p
    where p.id = poll_id and public.is_member(p.conversation_id)
  ));

create policy "Members can vote as themselves on open polls"
  on public.poll_votes for insert
  to authenticated
  with check (user_id = (select auth.uid()) and public.can_vote(poll_id));

create policy "Members can change their own vote on open polls"
  on public.poll_votes for update
  to authenticated
  using (user_id = (select auth.uid()) and public.can_vote(poll_id))
  with check (user_id = (select auth.uid()) and public.can_vote(poll_id));

-- A poll in a group or plan you can post in: the poll, its 2 to 6 options,
-- and a message that shows it. Returns the poll's id.
create function public.create_poll(conversation bigint, question text, options text[])
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  poll bigint;
  choices text[];
begin
  select array_agg(btrim(o)) into choices
    from unnest(options) as o
    where btrim(o) <> '';
  if not public.can_post(conversation)
     or not exists (select 1 from public.conversations as c
                    where c.id = conversation and c.kind in ('group', 'plan')) then
    raise exception 'You can only add polls to groups and plans you''re in.'
      using errcode = '42501';
  end if;
  if coalesce(cardinality(choices), 0) not between 2 and 6 then
    raise exception 'A poll needs 2 to 6 options.' using errcode = '22023';
  end if;

  insert into public.polls (conversation_id, created_by, question)
    values (conversation, me, btrim(question))
    returning id into poll;
  insert into public.poll_options (poll_id, label, position)
    select poll, choice, position::smallint
    from unnest(choices) with ordinality as t(choice, position);
  insert into public.messages (conversation_id, sender_id, body, poll_id)
    values (conversation, me, '📊 ' || btrim(question), poll);
  return poll;
end;
$$;

-- Closes a poll you made: no more votes, the result stays.
create function public.close_poll(poll bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.polls
    set closed_at = now()
    where id = poll
      and created_by = (select auth.uid())
      and closed_at is null;
  if not found then
    raise exception 'Only whoever made a poll can close it.'
      using errcode = '42501';
  end if;
end;
$$;

revoke execute on function
  public.create_plan(bigint, uuid[], text),
  public.create_poll(bigint, text, text[]),
  public.close_poll(bigint)
  from public, anon;
grant execute on function
  public.create_plan(bigint, uuid[], text),
  public.create_poll(bigint, text, text[]),
  public.close_poll(bigint)
  to authenticated;

-- Votes and closed polls show up live. Realtime applies the rules above.
alter publication supabase_realtime add table public.polls, public.poll_votes;

-- ── Log ─────────────────────────────────────────────────────────────────
insert into public.schema_migrations (version, name)
values ('0013', 'plans_and_polls');
