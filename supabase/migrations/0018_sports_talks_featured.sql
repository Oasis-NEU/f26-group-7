-- 0018: Two new niches, Sports and Talks, and `featured` on events.
--
-- Must match shared/niches.json, which the site and the engine read.

-- ── Niches ──────────────────────────────────────────────────────────────
alter table public.events drop constraint events_niche_check;
alter table public.events
  add constraint events_niche_check
    check (niche in (
      'Thrift', 'Markets', 'Records', 'Live music', 'Museums', 'Galleries',
      'Film', 'Stage', 'Books', 'Talks', 'Third spots', 'Outdoors', 'Sports',
      'Games', 'Makers'
    ));

alter table public.profiles drop constraint profiles_favorite_niches_check;
alter table public.profiles
  add constraint profiles_favorite_niches_check
    check (favorite_niches <@ array[
      'Thrift', 'Markets', 'Records', 'Live music', 'Museums', 'Galleries',
      'Film', 'Stage', 'Books', 'Talks', 'Third spots', 'Outdoors', 'Sports',
      'Games', 'Makers'
    ]::text[]);

-- ── Featured ────────────────────────────────────────────────────────────
-- The source's own pick (a college marks some events "featured"), which
-- Home's spotlight prefers. Only the engine sets it: people posting events
-- can't (it isn't in their column grant from 0014).
alter table public.events
  add column featured boolean not null default false;

-- ── Log ─────────────────────────────────────────────────────────────────
insert into public.schema_migrations (version, name)
values ('0018', 'sports_talks_featured');
