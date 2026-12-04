# Espial

Espial is a React app for finding small events near the T in Boston: every Red, Orange, Blue and Green Line station. The Home page searches events in Supabase (words, dates, niches, walking distance and price), groups them into a timetable, pins them on a map with the T lines, and refreshes when event rows change.

## Set up from scratch

You need Node.js 20 or newer, Python 3.13, and a [Supabase](https://supabase.com) project (or an invite to the team's).

1. **Install the site:** `npm install`.
2. **Site keys:** create `.env` in the repo root with the project's URL and its public (anon) key, from Supabase → Project Settings → API:

   ```env
   VITE_SUPABASE_URL=your-project-url
   VITE_SUPABASE_ANON_KEY=your-anon-key
   ```

   The public key is meant for browsers; the security rules decide what it can do.

3. **The database** (skip on the team's project, which is already set up): in Supabase's SQL Editor, run every file in `supabase/migrations/` in order, `0001` to the newest, then (on a database of your own, not the team's) `supabase/seed.sql` for sample events. `select * from schema_migrations` shows what's been run. See [supabase/README.md](supabase/README.md).
4. **Run it:** `npm run dev`, then open the address it prints.
5. **The engine** (optional, for real events): see [engine/README.md](engine/README.md). It needs Python, its own `engine/.env` with the **secret** key, and can run by itself twice a day.
6. **Sample people** (optional, for trying friends, chats and `/admin`): `engine/.venv/bin/python supabase/sample_people.py`. Sample Dev is an admin.

`.env` files are ignored by Git and must never be committed or pushed. The secret key only ever goes in `engine/.env`. Restart `npm run dev` after changing `.env`.

## Available commands

```bash
npm run dev       # Start the local Vite server
npm run build     # Create a production build
npm run lint      # Run ESLint
npm run test      # Run Vitest once
npm run test:watch
npm run check     # Run tests, lint, and build
npm run fetch-lines  # Re-download the T line shapes (only if the MBTA changes a route)
```

## Before a pull request

1. `npm run check`: about 400 tests (including an accessibility check of every page with [axe](https://github.com/dequelabs/axe-core)), lint, and a build.
2. `engine/.venv/bin/pytest engine` if you changed the engine.
3. If you changed the database: run the new migration, then `engine/.venv/bin/python supabase/check_rules.py` (every security rule, against the real database, signed in as the sample people) and `node supabase/check_live.js` (live updates only reach the right people).
4. `npm audit` should find nothing; `npm audit fix` (without `--force`) fixes most things.
5. Try the change in the browser, with the keyboard as well as the mouse.

GitHub runs steps 1 and 2 on every pull request (`.github/workflows/check.yml`) and shows a ✓ or ✗ on it. It needs no keys: the site's tests replace Supabase with fakes, and the engine's tests never go online. The database checks in step 3 still run here, because they use the real database.

## Deploying

The live site is **https://espial-boston.vercel.app**, hosted on [Vercel](https://vercel.com) (free plan).

- **How it updates:** every merge into `main` deploys by itself in about a minute. Each pull request also gets its own preview link, posted on the PR. Previews use the same database as the live site.
- **Settings:** in `vercel.json`:
  - **Addresses:** any address loads the site, so refreshing `/events/123` works.
  - **Security headers:** the page may only load its own code, Supabase and the map's tiles, and other sites can't put it in a frame.
  - **Caching:** files in `/assets` are kept for a year, since their names change with every build.
- **Link previews:** when iMessage, Discord, Slack or a search engine fetches `/events/:id`, `vercel.json` sends it to `api/event.js`. That returns a small page with the event's title, time, place and photo, plus schema.org Event details for Google's event search. People always get the site itself. (`api/_preview.js`; files starting with `_` aren't functions.)
- **Vercel's settings** (Project → Settings → Environment Variables): `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, the same public values as `.env`, for Production and Preview. Never the secret key.
- **Supabase's settings** (Authentication → URL Configuration):
  - **Site URL:** `https://espial-boston.vercel.app`.
  - **Redirect URLs:** `https://espial-boston.vercel.app/**` and `http://localhost:5173/**`, so password-reset and sign-up confirmation links work on both.
- **Email:** sign-up confirmations and password resets are sent through an Espial Gmail account (Authentication → Emails → SMTP Settings), because Supabase's built-in email only reaches the project's own team.

## Current routes

Anyone can see:

- `/` - event discovery: search, When, walking distance, price and niches, all kept in the address (`/?q=vinyl&when=weekend&niche=Records,Film&walk=10&near=Symphony&price=free`) so a filtered view can be shared. "Trending this week" (or "near" your home stop) shows the upcoming events people are going to, saving and sharing most, from counts only. Logged in, "Recommended for you" picks from this week's events with the reasons (your niches, friends going, the walk from your stop, events like ones you're going to, trending), and "Friends' plans" shows what your friends are going to lately (only what their privacy allows). These rows hide while filters are on. Exhibitions are in their own "On view" row instead of the timetable. A small map shows the same events, with a link to `/explore`.
- `/explore` - the full map: the same filters and address as `/`, with a map and a list that stay in step (pick a pin to mark its row, or "Show on map" to mark its pin). The walk filter is drawn as a circle.
- `/events/:id` - one event: details, directions, calendar, sharing, and Going / Interested / Save when logged in, with the friends who are going, "Make a plan" (a plan chat with friends) and "Share in a chat". Logged in, you can report it.
- `/u/:username` - someone's public profile, a friend button, and the events they're going to when their privacy lets you see them. Logged in, you can report or block them.
- `/welcome`, `/login`, `/signup` - what Espial is, and email-and-password accounts
- `/reset-password`, `/new-password` - "Forgot your password?": an emailed link (through Supabase) to choose a new one. Settings can change it too.
- `/privacy` - what Espial keeps, who sees it, other services, deleting your account, where events come from, and credits (linked from every page's footer)
- `/styleguide` - every color, component and form control

Need an account (logged-out visitors are sent to `/login`, then back):

- `/onboarding` - name, username, niches, home stop and school; required once before anything else
- `/profile` - your profile and your upcoming Going, Interested and Saved events
- `/friends` - friend requests, your friends, finding people by name or school, and people you might know
- `/notifications` - friend requests and acceptances, invites to groups and plans, changes to events you're into, friends going to them, reminders (24 and 2 hours before events you're going to) and news about events you posted. The bell in the header counts unread ones; Settings switches kinds off.
- `/events/new` - post an event you're hosting. It stays private until an admin approves it (see `supabase/README.md`), and your profile lists your posts and where they stand.
- `/messages`, `/messages/:id` - one-to-one chats, groups and plans with your friends: live, with unread counts (also next to Messages in the header), events shared from their pages, and polls in groups and plans (one vote each). In a plan, everyone answers In, Maybe or Out.
- `/settings` - edit your profile, photo, preferences and privacy, see who you've blocked (and unblock them); log out, or delete your account and everything that's yours
- `/admin` - admins only (anyone else gets "not found", and the database gives them nothing): approve or turn down posted events, the engine's health (each source's latest run, warning when one failed or hasn't run in over a day), and reports to dismiss or act on (take down an event, delete a message, suspend someone). The header shows Admin to admins.

**Privacy.** Your RSVPs (Going and Interested) are shown to the people your privacy setting allows: everyone logged in, your friends (the default), or only you. Saved events and friend lists are always private, and only a chat's members can read or post in it (between friends only). The database enforces this (migrations 0010 to 0019), and `supabase/check_rules.py` checks it.

**Limits.** To stop spam, the database refuses more than 20 messages a minute, 30 friend requests a day, 20 reports a day or 5 posted events a day from one person, with a "Slow down" message (migration 0016). Cancelling a friend request doesn't give it back, a request notifies someone at most once a day, and nobody can start more than 30 chats a day (0019).

**Boston time.** Every date and time is Boston's, wherever the visitor is: "Tonight", "this weekend" and "8 PM" mean Boston's, and an event posted for 7 PM is saved as 7 PM Boston time (`src/lib/dates.js`). `npm run check` also runs the time tests from California (`npm run test:elsewhere`).

**One card per event.** When two sources list the same event (same title, starting within 15 minutes, within 300 m), it shows once, from the host's own listing (`src/lib/duplicates.js`).

**When things go wrong.** A bar says when you're offline, and live updates catch up after a dropped connection. If the map's streets can't load, the map says so (the list still works). If your profile doesn't load, you get Try again instead of onboarding. Each page has its own tab title, and following a link starts the new page at the top with focus on it.

**Safety.** Anyone logged in can report an event, a person or a message (from its Report link); only admins see reports, and the person reported isn't told. Blocking someone ends your friendship, stops requests and one-to-one messages either way, hides your RSVPs from them whatever your setting, and hides you from each other's search and suggestions. They aren't told, and unblocking doesn't make you friends again.

## How the code is organized

```
src/
  pages/        one file per page (most load only when first visited)
  components/   pieces of pages; ui/ holds the shared buttons, fields, dialogs
  layouts/      the frames around pages (header, footer, skip link, crash catcher)
  lib/          talking to Supabase (events.js, friends.js, messages.js...),
                the hooks pages use (use*.js), and pure logic with its tests
  data/         the saved T line shapes
  test/         test setup and the accessibility helper
shared/         niches and T stops, read by both the site and the engine
supabase/       migrations, seed data, sample people, rule checks
engine/         the Python program that fetches events
```

A page asks a hook (`src/lib/use*.js`) for data; the hook calls a function in `src/lib/` that talks to Supabase, and TanStack Query caches it. Supabase's security rules decide what each person may read or change, so the browser is never trusted. If a page crashes, `src/components/ErrorBoundary.jsx` shows "Something went wrong" instead of a blank page. Errors shown to people go through `errorText()` (`src/lib/errors.js`), which keeps database wording out of sight.

Who's logged in comes from `useAuth()` in `src/lib/useAuth.js`; the route guards are in `src/components/Guards.jsx`. Data that changes (searches, an event, your RSVPs) loads through TanStack Query; the hooks are in `src/lib/useEventSearch.js`, `src/lib/useEvent.js` and `src/lib/useMyEvents.js`. The filters are read from and written to the address in `src/lib/filters.js`, and searches run in the database through `search_events()` (migration 0007).

The map is `src/components/EventMap.jsx` (MapLibre), loaded through `LazyEventMap.jsx` so the map library only downloads on pages with a map. What it draws is worked out in `src/lib/mapData.js`. The tests can't draw maps, so they replace `EventMap` with a stand-in.

Shared building blocks (buttons, form fields, avatars, dialogs, empty states) live in `src/components/ui/`. Colors are tokens in `src/index.css`; use the token names, never raw colors.

## Data sources and terms

What Espial uses, what each source's terms ask, and how we meet them. Read these again before adding a source, or if Espial ever makes money.

| Source                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | What we use                                                                                               | What its terms ask                                                                                                                                                                                                                              | How Espial meets it                                                                                                                                                                                        |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| College calendars (Northeastern, MassArt, Suffolk, Emmanuel, Boston University, MIT, Boston College), through their public [Localist](https://developer.localist.com/doc/api) APIs                                                                                                                                                                                                                                                                                     | Upcoming public events, read twice a day by the engine                                                    | Not confirmed. Concept3D (Localist's owner) says API access needs a license, but not whether that covers reading a college's public calendar.                                                                                                   | Public events only, twice a day, each linking back to its calendar. **To do:** ask each college's calendar team that this is fine.                                                                         |
| Calendar feeds offered for subscribing: [Downtown Boston Alliance](https://www.downtownboston.org/events/), [Fenway Community Center](https://fenwaycommunitycenter.org/calendar/), [Emerson Theatres](https://emersontheatres.org), [Boston Lyric Opera](https://blo.org/events/), [New England Conservatory](https://necmusic.edu) (its Trumba calendar, from "Subscribe" on the Jordan Hall events page), [Snell Library](https://northeastern.libcal.com/calendar) | Their upcoming events, twice a day                                                                        | Each offers the feed on its own calendar page ("Export Events" / "Subscribe"). No terms on reuse found.                                                                                                                                         | Only feeds the organization offers; each event links back to its page.                                                                                                                                     |
| [Boston Public Library](https://bpl.bibliocommons.com/v2/events) events RSS (BiblioCommons)                                                                                                                                                                                                                                                                                                                                                                            | Events at the Central, West End and Chinatown branches                                                    | BiblioCommons's terms allow RSS feeds, with "a link from each extract to an original presentation of that material".                                                                                                                            | Every event links to its page on the library's site.                                                                                                                                                       |
| [JamBase](https://data.jambase.com) Data API (free Developer plan)                                                                                                                                                                                                                                                                                                                                                                                                     | Concerts in Boston, twice a day (about 60 requests a month of the plan's 1,000)                           | Non-commercial use. A visible "Powered by JamBase" credit linked to jambase.com, and each event linked to the ticket link exactly as returned. Images belong to third parties; for public production use, cache them rather than hotlinking.    | The footer credit on every page; "Get tickets (via JamBase)" uses their link unchanged. **To do before going public:** cache JamBase's images.                                                             |
| [OpenStreetMap Nominatim](https://operations.osmfoundation.org/policies/nominatim/) (address lookups)                                                                                                                                                                                                                                                                                                                                                                  | Coordinates for event addresses that a feed doesn't map, and our hand-checked venues (`engine/venues.py`) | At most one request a second, an identifying User-Agent, cache results, credit OpenStreetMap (ODbL).                                                                                                                                            | One request a second, our own User-Agent, every answer saved and never asked twice (`engine/geocode.py`), credited on `/privacy`.                                                                          |
| [Ticketmaster Discovery API](https://developer.ticketmaster.com/support/terms-of-use/) (not switched on until its key is approved)                                                                                                                                                                                                                                                                                                                                     | Concerts, theatre and comedy                                                                              | Say how data is collected and used, in a privacy policy or every page's footer. Remove an event within 24 hours if its owner asks. Store events only "for reasonable periods". Don't earn money from the API, or replace Ticketmaster.com.      | `/privacy`, linked from every footer. Takedowns come in through Report and are handled from `/admin`. The engine only keeps upcoming events. Espial has no ads or sales, and links to Ticketmaster to buy. |
| [OpenFreeMap](https://openfreemap.org/) (streets, Positron style)                                                                                                                                                                                                                                                                                                                                                                                                      | Map tiles, no key                                                                                         | Credit "OpenFreeMap © OpenMapTiles Data from OpenStreetMap"; MapLibre adds it. No usage limits. Whoever sets it up must be 18 or over.                                                                                                          | The credit shows in the map's corner, and on `/privacy`.                                                                                                                                                   |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) (the data under the map)                                                                                                                                                                                                                                                                                                                                                                                      | Through OpenFreeMap                                                                                       | Credit "© OpenStreetMap contributors" and link to its license.                                                                                                                                                                                  | The map's credit links to it.                                                                                                                                                                              |
| [MBTA V3 API](https://www.mbta.com/developers/v3-api)                                                                                                                                                                                                                                                                                                                                                                                                                  | T line shapes, saved in `src/data/t-lines.json` by `npm run fetch-lines`; the site never calls the MBTA   | Governed by the MassDOT Developers License Agreement (2009): credit MassDOT as the data's provider; no MassDOT or MBTA logos or trademarks with the data; don't imply a partnership or claim the data. Combining it with other data is allowed. | The map and `/privacy` say "MBTA data from MassDOT", and `/privacy` says Espial isn't affiliated. No MBTA logos (the stripe and line badges are just the line colors).                                     |

### Sources we looked at and aren't using (yet)

- **SeatGeek API:** its [API terms](https://seatgeek.com/api-terms) (March 17, 2025) forbid "systematically download and/or store SeatGeek Materials", which is how the engine works. They also require a SeatGeek logo linking to seatgeek.com wherever their events appear, a terms of service every user accepts naming SeatGeek as a third-party beneficiary, audits, 24-hour security-incident reports, and indemnity. Not used unless SeatGeek agrees in writing (tech-architecture@seatgeek.com).
- **The Boston Calendar / Joyraft** (the same company): no feed or API is offered, and [Joyraft's terms](https://joyraft.com/terms) forbid scraping and "unauthorized use of any server API". Only with their written permission.
- **Eventbrite API:** public event search was shut down in 2019–2020; what's left only lists an organization's own events.
- **Meetup API:** needs a paid Meetup Pro subscription (since February 2025), and Meetup can still refuse access.
- **Google Places API:** venues, hours and ratings, not events; needs a billing account, and limits how long results can be kept.
- **Scraping anything:** never. Official APIs and published feeds only.
- **Harvard's main calendar:** blocks automated access (403).
- **Emerson College's main calendar, Harvard's Countway Library, Tufts School of Medicine, Wentworth:** their feeds work, but almost everything is all-day, members-only, research workshops, holidays or exams.
- **Venues checked (December 2026):** MGM Music Hall, House of Blues, the Paradise and Brighton Music Hall sell through Ticketmaster (they'll come with its key; JamBase already covers most). The Middle East, The Sinclair, Roadrunner and Club Passim come through JamBase. The Sinclair's own RSS has only two weeks and no show times. The Red Room at Café 939 (Berklee's terms), Symphony Hall (the BSO's terms forbid automated access and copying) and The Bebop (no feed) would need permission. Slade's has no working website.
- **City of Boston events RSS** (boston.gov/rss/events): allowed, but mostly civic meetings; could be added with strict filtering.
- **Luma, ArtsBoston:** have feeds, but their terms need written permission. Worth asking.
- **Bandsintown** (single-artist keys only), **Songkick** (closed), **DICE / Ticket Tailor / Humanitix** (organizers' own events only), **Resident Advisor, Do617, Boston Globe, Patch** (terms forbid reuse), **PredictHQ, AllEvents** (paid).

## Supabase

The database's structure lives in `supabase/migrations/`, one numbered SQL file per change, and `supabase/seed.sql` adds sample events. Read [supabase/README.md](supabase/README.md) before changing the database. Public event reads are handled in `src/lib/events.js`; the browser does not perform privileged writes.

## Engine

`engine/` is a Python program that fetches real events (college calendars from Northeastern, MassArt, Suffolk, Emmanuel, Boston University, MIT and Boston College, calendar feeds from downtown venues and Fenway Community Center, the Boston Public Library, JamBase concerts, and Ticketmaster once its key is approved; more sources plug into `engine/sources/`), keeps the ones near our stops that fit a niche, notices changed plans for the yellow alerts, and saves them to Supabase. It has its own keys in `engine/.env`, and can run by itself twice a day on this Mac (`engine/schedule/install.sh`). Setup, running and adding a source are in [engine/README.md](engine/README.md).

```bash
engine/.venv/bin/python engine/run.py --dry-run
engine/.venv/bin/pytest engine
```

## Troubleshooting

- **The site shows no events:** the sample events have dates relative to the day `seed.sql` ran; run it again to refresh them. Real events need the engine (`engine/README.md`).
- **"Missing Supabase settings" or nothing loads:** `.env` is missing or misspelled; restart `npm run dev` after fixing it.
- **Port 5173 is taken:** Vite picks the next free port and prints it.
- **A page says "Something went wrong" after an update:** reload; the browser had an old copy of the page.
- **The engine's schedule runs old code:** it runs whatever branch is checked out on this Mac, so keep `main` checked out when you're not working on something.
- **A chat says something's unread that you've read:** the database's clock can be slightly ahead of yours; this is handled (`readUpTo()` in `src/lib/messages.js`), so tell the team if it happens.

## Git workflow

The shared integration branch is `origin/main`. Make one short-lived branch per feature, starting from the latest `main`, and name it for what it holds, without a person's name or a step number, such as `accounts` or `interactive-map`:

```bash
git switch main
git pull
git switch -c interactive-map
```

Open a pull request into `main` when the feature is done, and delete the branch after it merges.

Before pushing, verify the branch and worktree:

```bash
git status
git branch --show-current
git branch -vv
```

Push feature work with `git push -u origin HEAD` and open a pull request into `main`. Never stage or push `.env`, Supabase keys, or other local secrets.
