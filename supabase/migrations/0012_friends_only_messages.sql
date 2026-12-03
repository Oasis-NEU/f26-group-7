-- 0012: Only friends can keep messaging one-to-one.
--
-- Before: anyone in a one-to-one chat could post in it, so unfriending
-- someone didn't stop their messages. Now, in a one-to-one chat, you can
-- only post while the two of you are still friends. The chat's history
-- stays readable. Group chats are unchanged: members can post.

-- Whether the person asking may post in a chat: they're in it, and it's a
-- group or they're still friends with the other person. Runs with the
-- database's own permissions, like is_member() in 0011.
create function public.can_post(conversation bigint)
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
         where c.id = conversation and c.kind = 'group'
       )
       or exists (
         select 1 from public.conversation_members as m
         where m.conversation_id = conversation
           and m.user_id <> (select auth.uid())
           and public.are_friends((select auth.uid()), m.user_id)
       )
     )
$$;

revoke execute on function public.can_post(bigint) from public, anon;
grant execute on function public.can_post(bigint) to authenticated;

-- The sending rule from 0011, with can_post() in place of is_member().
drop policy "Members can send messages as themselves" on public.messages;

create policy "Members can send messages as themselves"
  on public.messages for insert
  to authenticated
  with check (
    sender_id = (select auth.uid())
    and public.can_post(conversation_id)
    and (event_id is null or exists (
      select 1 from public.events as e
      where e.id = event_id and e.status = 'published'
    ))
  );

-- ── Log ─────────────────────────────────────────────────────────────────
insert into public.schema_migrations (version, name)
values ('0012', 'friends_only_messages');
