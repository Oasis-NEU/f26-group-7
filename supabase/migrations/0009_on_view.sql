-- 0009: Exhibitions that are "on view" for weeks, not at one time.
--
-- Most events start at a time and last a few hours. An exhibition is on
-- view from its first day to its last. It's saved with start_at = its
-- first day (midnight in Boston) and ends_at = the day after its last day,
-- and kind = 'exhibition', so the site can show "On view through Dec 20"
-- instead of a time.

alter table public.events
  add column kind text not null default 'event',
  add constraint events_kind_check
    check (kind in ('event', 'exhibition')),
  -- An exhibition needs its closing day.
  add constraint events_exhibition_ends_check
    check (kind <> 'exhibition' or ends_at is not null);

-- ── Search ──────────────────────────────────────────────────────────────
-- Same as 0007, except the dates: an exhibition matches any dates it's on
-- view during, not just the week it opened. Everything else is unchanged.
create or replace function public.search_events(
  q text default null,
  starts_after timestamptz default null,
  starts_before timestamptz default null,
  niches text[] default null,
  near_lat double precision default null,
  near_lng double precision default null,
  within_m double precision default null,
  free_only boolean default false,
  max_price numeric default null
)
returns setof public.events
language sql
stable
set search_path = ''
as $$
  select e.*
  from public.events as e,
       (select public.prefix_query(q) as words) as typed
  where (typed.words is null
         or numnode(typed.words) = 0  -- only words like "the"
         or e.search @@ typed.words)
    and (starts_after is null
         or e.start_at >= starts_after
         or (e.kind = 'exhibition' and e.ends_at > starts_after))
    and (starts_before is null or e.start_at < starts_before)
    and (niches is null or cardinality(niches) = 0 or e.niche = any (niches))
    and (not free_only or e.is_free)
    and (max_price is null or e.is_free or e.price_min <= max_price)
    and (within_m is null or near_lat is null or near_lng is null
         or (e.lat is not null
             and public.distance_m(near_lat, near_lng, e.lat, e.lng) <= within_m))
  order by e.start_at
$$;

-- ── Log ─────────────────────────────────────────────────────────────────
insert into public.schema_migrations (version, name)
values ('0009', 'on_view');
