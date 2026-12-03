# Espial

Espial is a React app for finding small events around Fenway and downtown Boston. The Home page searches events in Supabase (words, dates, niches, walking distance and price), groups them into a timetable, pins them on a map with the T lines, and refreshes when event rows change.

## Local setup

Requirements: Node.js and npm.

```bash
npm install
npm run dev
```

Create a local `.env` file with the Supabase values used by the app:

```env
VITE_SUPABASE_URL=your-project-url
VITE_SUPABASE_ANON_KEY=your-anon-key
```

`.env` files are ignored by Git and must never be committed or pushed. Restart the Vite server after changing environment variables.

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

## Current routes

Anyone can see:

- `/` - event discovery: search, When, walking distance, price and niches, all kept in the address (`/?q=vinyl&when=weekend&niche=Records,Film&walk=10&near=Symphony&price=free`) so a filtered view can be shared. "Trending this week" (or "near" your home stop) shows the upcoming events people are going to, saving and sharing most, from counts only. Logged in, "Recommended for you" picks from this week's events with the reasons (your niches, friends going, the walk from your stop, events like ones you're going to, trending), and "Friends' plans" shows what your friends are going to lately (only what their privacy allows). These rows hide while filters are on. Exhibitions are in their own "On view" row instead of the timetable. A small map shows the same events, with a link to `/explore`.
- `/explore` - the full map: the same filters and address as `/`, with a map and a list that stay in step (pick a pin to mark its row, or "Show on map" to mark its pin). The walk filter is drawn as a circle.
- `/events/:id` - one event: details, directions, calendar, sharing, and Going / Interested / Save when logged in, with the friends who are going, "Make a plan" (a plan chat with friends) and "Share in a chat". Logged in, you can report it.
- `/u/:username` - someone's public profile, a friend button, and the events they're going to when their privacy lets you see them. Logged in, you can report or block them.
- `/welcome`, `/login`, `/signup` - what Espial is, and email-and-password accounts
- `/styleguide` - every color, component and form control

Need an account (logged-out visitors are sent to `/login`, then back):

- `/onboarding` - name, username, niches, home stop and school; required once before anything else
- `/profile` - your profile and your upcoming Going, Interested and Saved events
- `/friends` - friend requests, your friends, finding people by name or school, and people you might know
- `/notifications` - friend requests and acceptances, invites to groups and plans, changes to events you're into, friends going to them, reminders (24 and 2 hours before events you're going to) and news about events you posted. The bell in the header counts unread ones; Settings switches kinds off.
- `/events/new` - post an event you're hosting. It stays private until an admin approves it (see `supabase/README.md`), and your profile lists your posts and where they stand.
- `/messages`, `/messages/:id` - one-to-one chats, groups and plans with your friends: live, with unread counts (also next to Messages in the header), events shared from their pages, and polls in groups and plans (one vote each). In a plan, everyone answers In, Maybe or Out.
- `/settings` - edit your profile, photo, preferences and privacy, see who you've blocked (and unblock them); log out
- `/admin` - admins only (anyone else gets "not found", and the database gives them nothing): approve or turn down posted events, the engine's health (each source's latest run, warning when one failed or hasn't run in over a day), and reports to dismiss or act on. The header shows Admin to admins.

**Privacy.** Your RSVPs (Going and Interested) are shown to the people your privacy setting allows: everyone logged in, your friends (the default), or only you. Saved events and friend lists are always private, and only a chat's members can read or post in it (between friends only). The database enforces this (migrations 0010 to 0015), and `supabase/check_rules.py` checks it.

**Safety.** Anyone logged in can report an event, a person or a message (from its Report link); only admins see reports, and the person reported isn't told. Blocking someone ends your friendship, stops requests and one-to-one messages either way, hides your RSVPs from them whatever your setting, and hides you from each other's search and suggestions. They aren't told, and unblocking doesn't make you friends again.

Who's logged in comes from `useAuth()` in `src/lib/useAuth.js`; the route guards are in `src/components/Guards.jsx`. Data that changes (searches, an event, your RSVPs) loads through TanStack Query; the hooks are in `src/lib/useEventSearch.js`, `src/lib/useEvent.js` and `src/lib/useMyEvents.js`. The filters are read from and written to the address in `src/lib/filters.js`, and searches run in the database through `search_events()` (migration 0007).

The map is `src/components/EventMap.jsx` (MapLibre), loaded through `LazyEventMap.jsx` so the map library only downloads on pages with a map. What it draws is worked out in `src/lib/mapData.js`. The tests can't draw maps, so they replace `EventMap` with a stand-in.

Shared building blocks (buttons, form fields, avatars, dialogs, empty states) live in `src/components/ui/`. Colors are tokens in `src/index.css`; use the token names, never raw colors.

## Map data

- **Streets:** [OpenFreeMap](https://openfreemap.org/)'s Positron style, built from [OpenStreetMap](https://www.openstreetmap.org/copyright). Free and with no key; the map shows their credits in its corner.
- **T lines:** track shapes from the [MBTA's V3 API](https://www.mbta.com/developers/v3-api), saved in `src/data/t-lines.json` by `npm run fetch-lines` (`scripts/fetch-t-lines.js`). The site reads the saved file and never calls the MBTA. The map credits the MBTA, as its license asks.

## Supabase

The database's structure lives in `supabase/migrations/`, one numbered SQL file per change, and `supabase/seed.sql` adds sample events. Read [supabase/README.md](supabase/README.md) before changing the database. Public event reads are handled in `src/lib/events.js`; the browser does not perform privileged writes.

## Engine

`engine/` is a Python program that fetches real events (college calendars from Northeastern, MassArt and Suffolk, and Ticketmaster once its key is approved; more sources plug into `engine/sources/`), keeps the ones near our stops that fit a niche, notices changed plans for the yellow alerts, and saves them to Supabase. It has its own keys in `engine/.env`, and can run by itself twice a day on this Mac (`engine/schedule/install.sh`). Setup, running and adding a source are in [engine/README.md](engine/README.md).

```bash
engine/.venv/bin/python engine/run.py --dry-run
engine/.venv/bin/pytest engine
```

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
