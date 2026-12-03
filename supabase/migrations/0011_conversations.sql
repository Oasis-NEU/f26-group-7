-- 0011: Chats. One-to-one and group conversations, unread counts, and
-- events shared into a chat. Replaces the one-to-one messages table from
-- 0002, which had no rows.
--
-- Messaging is between friends: you can start a chat with, or add to a
-- group, only people you're friends with (are_friends() from 0010).

-- ── The old table ───────────────────────────────────────────────────────
alter publication supabase_realtime drop table public.messages;
drop table public.messages;

-- ── Tables ──────────────────────────────────────────────────────────────
create table public.conversations (
  id bigint generated always as identity primary key,
  kind text not null,
  -- A group's name. One-to-one chats are named after the other person.
  title text,
  -- One-to-one chats only: both people's ids in a fixed order, so there's
  -- exactly one chat per pair.
  direct_key text unique,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  -- When the newest message was sent, for ordering the inbox.
  last_message_at timestamptz,
  constraint conversations_kind_check check (kind in ('direct', 'group')),
  constraint conversations_shape_check check (
    (kind = 'direct' and direct_key is not null and title is null)
    or (kind = 'group' and direct_key is null
        and char_length(btrim(title)) between 1 and 60)
  )
);

create table public.conversation_members (
  conversation_id bigint not null
    references public.conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  -- Messages after this, from someone else, are unread.
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create index conversation_members_user_idx
  on public.conversation_members (user_id);

create table public.messages (
  id bigint generated always as identity primary key,
  conversation_id bigint not null
    references public.conversations (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  body text not null,
  -- An event shared into the chat. If it's deleted, the message stays.
  event_id bigint references public.events (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint messages_body_check
    check (char_length(btrim(body)) between 1 and 2000)
);

create index messages_conversation_idx
  on public.messages (conversation_id, created_at);

-- ── Who's in a chat ─────────────────────────────────────────────────────
-- Whether the person asking is a member. Runs with the database's own
-- permissions, so the rules below can use it without looping.
create function public.is_member(conversation bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.conversation_members as m
    where m.conversation_id = conversation
      and m.user_id = (select auth.uid())
  )
$$;

revoke execute on function public.is_member(bigint) from public, anon;
grant execute on function public.is_member(bigint) to authenticated;

-- ── Security rules ──────────────────────────────────────────────────────
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;

-- Logged-out visitors can't touch any of it. Chats and members are only
-- created through the functions below; people can send messages, mark
-- their own chats read, and leave groups.
revoke all on public.conversations, public.conversation_members,
  public.messages from anon, authenticated;
grant select on public.conversations, public.conversation_members,
  public.messages to authenticated;
grant insert (conversation_id, sender_id, body, event_id)
  on public.messages to authenticated;
grant update (last_read_at) on public.conversation_members to authenticated;
grant delete on public.conversation_members to authenticated;

create policy "Members can see their chats"
  on public.conversations for select
  to authenticated
  using (public.is_member(id));

create policy "Members can see who else is in their chats"
  on public.conversation_members for select
  to authenticated
  using (public.is_member(conversation_id));

create policy "People can mark their own chats read"
  on public.conversation_members for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "People can leave groups"
  on public.conversation_members for delete
  to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.conversations as c
      where c.id = conversation_id and c.kind = 'group'
    )
  );

create policy "Members can read their chats' messages"
  on public.messages for select
  to authenticated
  using (public.is_member(conversation_id));

create policy "Members can send messages as themselves"
  on public.messages for insert
  to authenticated
  with check (
    sender_id = (select auth.uid())
    and public.is_member(conversation_id)
    and (event_id is null or exists (
      select 1 from public.events as e
      where e.id = event_id and e.status = 'published'
    ))
  );

-- ── Keeping chats up to date ────────────────────────────────────────────
-- A new message moves its chat to the top of the inbox, and counts as read
-- for the person who sent it.
create function public.after_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.conversations
    set last_message_at = new.created_at
    where id = new.conversation_id;
  update public.conversation_members
    set last_read_at = new.created_at
    where conversation_id = new.conversation_id
      and user_id = new.sender_id
      and last_read_at < new.created_at;
  return null;
end;
$$;

create trigger messages_after_insert
  after insert on public.messages
  for each row execute function public.after_message();

-- Tell the website when messages arrive, so chats update live. Realtime
-- applies the same rules, so people only hear about their own chats.
alter publication supabase_realtime add table public.messages;

-- ── Starting and joining chats ──────────────────────────────────────────
-- Your one-to-one chat with a friend, made the first time it's needed.
create function public.start_direct(other uuid)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  pair text;
  chat bigint;
begin
  if me is null or other = me or not public.are_friends(me, other) then
    raise exception 'You can only message your friends.'
      using errcode = '42501';
  end if;

  pair := least(me::text, other::text) || ':' || greatest(me::text, other::text);
  select c.id into chat from public.conversations as c where c.direct_key = pair;
  if chat is null then
    insert into public.conversations (kind, direct_key, created_by)
      values ('direct', pair, me)
      returning id into chat;
    insert into public.conversation_members (conversation_id, user_id)
      values (chat, me), (chat, other);
  end if;
  return chat;
end;
$$;

-- A new group with you and some of your friends.
create function public.create_group(title text, members uuid[])
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  person uuid;
  chat bigint;
begin
  if me is null or coalesce(cardinality(members), 0) = 0 then
    raise exception 'Pick at least one friend.' using errcode = '22023';
  end if;
  foreach person in array members loop
    if person = me or not public.are_friends(me, person) then
      raise exception 'You can only add your friends.' using errcode = '42501';
    end if;
  end loop;

  insert into public.conversations (kind, title, created_by)
    values ('group', btrim(title), me)
    returning id into chat;
  insert into public.conversation_members (conversation_id, user_id)
    select chat, person_id
    from (select me as person_id union select unnest(members)) as people;
  return chat;
end;
$$;

-- Adds one of your friends to a group you're in.
create function public.add_to_group(conversation bigint, person uuid)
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
                    where c.id = conversation and c.kind = 'group')
     or not public.are_friends(me, person) then
    raise exception 'You can only add your friends to groups you''re in.'
      using errcode = '42501';
  end if;
  insert into public.conversation_members (conversation_id, user_id)
    values (conversation, person)
    on conflict do nothing;
end;
$$;

-- ── The inbox ───────────────────────────────────────────────────────────
-- Your chats, newest first: who else is in each, the last message, and how
-- many messages you haven't read. Runs with your own permissions, so the
-- rules above apply.
create function public.my_conversations()
returns table (
  id bigint,
  kind text,
  title text,
  last_message_at timestamptz,
  others jsonb,
  last_body text,
  last_sender uuid,
  unread integer
)
language sql
stable
set search_path = ''
as $$
  select c.id, c.kind, c.title, c.last_message_at,
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'id', p.id,
                    'username', p.username,
                    'display_name', p.display_name,
                    'avatar_url', p.avatar_url)
                  order by p.display_name, p.username)
           from public.conversation_members as other
           join public.profiles as p on p.id = other.user_id
           where other.conversation_id = c.id
             and other.user_id <> me.user_id
         ), '[]'::jsonb),
         last.body,
         last.sender_id,
         (select count(*)::integer
          from public.messages as x
          where x.conversation_id = c.id
            and x.sender_id <> me.user_id
            and x.created_at > me.last_read_at)
  from public.conversation_members as me
  join public.conversations as c on c.id = me.conversation_id
  left join lateral (
    select y.body, y.sender_id
    from public.messages as y
    where y.conversation_id = c.id
    order by y.created_at desc
    limit 1
  ) as last on true
  where me.user_id = (select auth.uid())
  order by coalesce(c.last_message_at, c.created_at) desc
$$;

-- How many unread messages you have in all, for the header.
create function public.unread_total()
returns integer
language sql
stable
set search_path = ''
as $$
  select count(*)::integer
  from public.messages as x
  join public.conversation_members as me
    on me.conversation_id = x.conversation_id
   and me.user_id = (select auth.uid())
  where x.sender_id <> me.user_id
    and x.created_at > me.last_read_at
$$;

revoke execute on function public.start_direct(uuid),
  public.create_group(text, uuid[]),
  public.add_to_group(bigint, uuid),
  public.my_conversations(),
  public.unread_total()
  from public, anon;
grant execute on function public.start_direct(uuid),
  public.create_group(text, uuid[]),
  public.add_to_group(bigint, uuid),
  public.my_conversations(),
  public.unread_total()
  to authenticated;
revoke execute on function public.after_message() from public, anon, authenticated;

-- ── Log ─────────────────────────────────────────────────────────────────
insert into public.schema_migrations (version, name)
values ('0011', 'conversations');
