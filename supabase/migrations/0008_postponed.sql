-- 0008: "Postponed" as a changed plan.
--
-- Sources like Ticketmaster mark some events postponed: off for now, with
-- a new date still to come. The "Delayed" alert needs a new time, so
-- postponed gets its own change type. The engine sets it; the site shows
-- "Postponed: new date to come".

-- Before running: the events table was first made by hand, so check the
-- rule's name. This only reads, and should print events_change_type_check:
--
--   select conname from pg_constraint
--   where conrelid = 'public.events'::regclass
--     and conname like '%change_type%';
--
-- If it prints a different name, stop and ask. If this file is run anyway,
-- it fails without changing anything.

-- The rule from 0001 is replaced with one that also allows 'postponed'.
alter table public.events
  drop constraint events_change_type_check,
  add constraint events_change_type_check
    check (change_type in ('delayed', 'early', 'cancelled', 'detour', 'postponed'));

-- ── Log ─────────────────────────────────────────────────────────────────
insert into public.schema_migrations (version, name)
values ('0008', 'postponed');
