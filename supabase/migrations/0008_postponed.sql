-- 0008: "Postponed" as a changed plan.
--
-- Sources like Ticketmaster mark some events postponed: off for now, with
-- a new date still to come. The "Delayed" alert needs a new time, so
-- postponed gets its own change type. The engine sets it; the site shows
-- "Postponed: new date to come".

-- The rule from 0001 is replaced with one that also allows 'postponed'.
-- (If this says the rule doesn't exist, nothing has changed; ask before
-- running anything else.)
alter table public.events
  drop constraint events_change_type_check,
  add constraint events_change_type_check
    check (change_type in ('delayed', 'early', 'cancelled', 'detour', 'postponed'));

-- ── Log ─────────────────────────────────────────────────────────────────
insert into public.schema_migrations (version, name)
values ('0008', 'postponed');
