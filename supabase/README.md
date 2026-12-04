# Database

Espial's database is a Supabase (Postgres) project. This folder holds the
database's whole history, so the code and the database always match.

```
supabase/
  migrations/   every change to the database's structure, in order
  seed.sql      sample events for building the site
```

## Migrations

A migration is one SQL file that makes one change to the database's
structure: a new table, a new column, a new security rule. The files are
numbered and run in order, like commits for the database.

| File | What it did |
| --- | --- |
| `0001_events.sql` | The `events` table |
| `0002_existing_tables.sql` | Records `profiles`, `rsvps`, `messages` and the `events` source columns, which were first made in the dashboard |
| `0003_migration_log.sql` | The `schema_migrations` log table |
| `0004_events_details.sql` | Event details (description, image, end time, location, price, adults only, status), rules for valid niches, lines and prices, one row per `(source, source_id)`, search, and "only published events are public" |
| `0005_profiles_details.sql` | Profile details (username, bio, school, home stop, privacy, role, onboarding), private columns readable only through `my_profile()`, safer profile editing, and the `avatars` photo bucket |
| `0006_rsvps_and_saves.sql` | Going/Interested on RSVPs (only the status can change), a going count that only counts Going, and the private `saves` table |
| `0007_search_events.sql` | `search_events()`: one search for words (matching the start of words, so "rec" finds "records"), dates, niches, walking distance from a stop, and price, plus the `distance_m()` helper |
| `0008_postponed.sql` | Allows `'postponed'` as a changed plan (off for now, new date to come), which the engine sets |
| `0009_on_view.sql` | Exhibitions: `kind` (`'event'` or `'exhibition'`) and a search that finds an exhibition on any day it's on view |
| `0010_friends.sql` | Friend requests (`friendships`), privacy for RSVPs (`can_see_rsvps()`: everyone logged in, friends, or only me), and `friend_suggestions()` |
| `0011_conversations.sql` | Chats: replaces the empty one-to-one `messages` with `conversations`, `conversation_members` and `messages` (1-on-1 and groups, between friends), unread counts, shared events, and live updates |
| `0012_friends_only_messages.sql` | One-to-one chats only accept messages while the two people are still friends (`can_post()`), so unfriending stops someone's messages |
| `0013_plans_and_polls.sql` | Plans (a chat about one event, with In / Maybe / Out answers) and polls in groups and plans (one vote each, live, closable by their maker) |
| `0014_notifications.sql` | Notifications made by triggers (friend requests, invites, event changes, friends going, reviews), reminders every 15 minutes with pg_cron, notification settings, and posting events for approval (`review_event()`, admins only) |
| `0015_admin_and_trending.sql` | Blocking (ends the friendship, stops requests and one-to-one messages, hides RSVPs, search and suggestions), reports (admins see them, `handle_report()`), engine runs for `/admin`, admins reading every event, `trending_events()` (counts only) and `search_people()` |
| `0016_hardening.sql` | Rate limits (20 messages a minute, 30 friend requests, 20 reports and 5 posted events a day; refused with "Slow down: ..."), indexes for lookups by event and every link between tables, and `delete_my_account()` |
| `0017_advisor_fixes.sql` | Fixes for what Supabase's advisors found: security rules that work out who you are once per query, one reading rule per table, trigger functions nobody can call, and a duplicate index (made by hand before migrations) dropped |
| `0018_sports_talks_featured.sql` | Two more niches (Sports, Talks) and `featured` on events, for Home's spotlight |
| `0019_account_safety.sql` | Suspending accounts (`banned_at`: no posting, messaging, requests, new chats, reports or profile changes), admins deleting reported messages and suspending people (`handle_report()`), friend requests counted even when cancelled (and notifying once a day), a limit of 30 new chats a day, and limits the database enforces: web-only event links, posted events' lengths, and profile photos only from your own upload |
| `0020_go_live.sql` | Going live: sample people hidden from real people (`is_sample`, `sees_samples()`; they still see each other, for the checks), and the public `event-images` bucket for copies of event photos (only the engine writes) |

Before running `0008_postponed.sql`, run the read-only check at the top
of the file: it confirms the name of the rule it replaces.

### Rules

1. **Never change the database by clicking around the dashboard.** Every
   change goes in a migration file, so the rest of the team can see it.
2. **Never edit a migration that has been run.** To change something, add
   a new file.
3. **Claim the next number in the team chat** before you start, so two
   people don't both write `0004`.

### Adding a migration

1. Create `supabase/migrations/000N_short_name.sql`, using the next number.
2. Turn on row level security for any new table and add its policies in
   the same file.
3. End the file with its row in the log:
   ```sql
   insert into public.schema_migrations (version, name)
   values ('000N', 'short_name');
   ```
4. In Supabase, open **SQL Editor**, then a new tab. Paste the whole file,
   make sure nothing is highlighted (only highlighted text runs), and click
   **Run**.
5. Open a pull request with the file, and say in it that it has been run.

### What has been run?

```sql
select * from public.schema_migrations order by version;
```

If a file is in `migrations/` but not in this list, it hasn't been run yet.

## Sample data

**The team's database doesn't use the sample events any more** (removed in
December 2026, once real sources covered most niches): don't run `seed.sql`
there. It's for a fresh database of your own, to build and test with before
the engine has filled it.

`seed.sql` adds about 50 made-up events over the next 30 days, plus two
exhibitions on view for weeks, with dates counted from today, so they
always show on the site. They cover every
niche, stop and alert, a range of prices and walking distances, and three
21+ events. Every row has `source = 'seed'`. Running the file again
replaces the old sample rows with fresh dates and never touches real
events.

Three of the rows are hidden on purpose: two `pending` and one `rejected`,
like events people post that haven't been approved. If any of them
(`seed:52`, `seed:53`, `seed:54`) ever shows on the site, the "only
published events are public" rule from 0004 is broken.

The sample data goes stale: after a week the first events have passed, and
after a month the site is empty. Run it again to move every event forward.

To run it: open a new SQL Editor tab, paste all of `seed.sql`, and click
**Run**. The warning about a destructive query comes from the `delete`
line, which only removes earlier sample rows.

To remove all sample events:

```sql
delete from public.events where source = 'seed';
```

Deleting an event also deletes any RSVPs and saves on it, so **re-running
the seed clears every RSVP and save on the sample events**. That's fine
for test data, but worth knowing before you refresh the dates.

## Sign-in settings

These live in the dashboard under **Authentication**, not in a migration:

- **Sign In / Providers → Email**: on, with email and password.
- **Confirm email**: off while developing, because Supabase's built-in
  email sender only allows a few emails an hour. **Turn it back on (and
  set up a real email sender) before real people use the site.**
- **URL Configuration → Site URL**: `http://localhost:5173`, so links in
  Supabase emails come back to your computer.

## Keys

The website uses the public anon key from `.env`. It can only do what the
security rules allow. The engine uses the secret key, from `engine/.env`,
which never goes in the website or in git.

## Rows from the engine

The engine (`engine/run.py`) saves events with `source` set to where they
came from (`'northeastern'`, `'massart'`, `'suffolk'`, `'ticketmaster'`) and `source_id` set to that site's own id. It
updates them on every run, matching on `(source, source_id)`, and never
touches `going`, `status` or `submitted_by`, or rows from other sources
such as the sample events (`'seed'`). See `engine/README.md`.

## Sample people, and checking the rules

`sample_people.py` makes four made-up accounts (`sample-*@example.com`)
with different privacy settings, friendships, RSVPs, two chats and a plan
with a poll, so friends and privacy can be tried before there are real
users. Dev is an admin, so there's someone to try `/admin` as, with a
posted event waiting for approval and a report to see. `check_rules.py` signs
in as them, the way the website does, and checks every friends and
privacy and chat rule against the real database. Both need migrations
0010 to 0016 and the engine's keys:

```bash
engine/.venv/bin/python supabase/sample_people.py           # make them (again)
engine/.venv/bin/python supabase/check_rules.py             # PASS or FAIL per rule
node supabase/check_live.js                                 # live updates only reach chat members
engine/.venv/bin/python supabase/sample_people.py --remove  # delete them
```

## Supabase's advisors

The dashboard's **Advisors** (Security and Performance) check the database
for common problems. Run them after a migration. Some warnings are expected:

- "Signed-in users can execute SECURITY DEFINER function": the functions
  the site calls (`create_group`, `delete_my_account`...) and the helpers
  the security rules use (`can_post`, `is_admin`...). Each checks who's
  asking; `check_rules.py` proves they refuse what they should.
- "Public can execute" `trending_events`: on purpose; it only returns counts.

## Admins

Admins use `/admin`: they approve or turn down the events people post,
see how the engine's runs went, and handle reports. Only the dashboard can make someone an admin: in the
SQL Editor, with their username,

```sql
update public.profiles set role = 'admin' where username = 'your_username';
```

**Suspending (0019).** On `/admin`, a reported person can be suspended, and a reported message deleted (with its sender suspended, if needed). A suspended person can still log in and look around, and sees a notice saying so. They can't post events, send messages or friend requests, start chats, report, or change their profile. To undo a suspension, in the SQL Editor:

```sql
update public.profiles set banned_at = null where username = 'their_username';
```

