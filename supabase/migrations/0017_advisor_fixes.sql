-- 0017: Fixes for what Supabase's Security and Performance Advisors found
-- after 0016. Who can read or change what doesn't change.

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
values ('0017', 'advisor_fixes');
