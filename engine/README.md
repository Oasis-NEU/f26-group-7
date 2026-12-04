# Engine

The engine is a Python program that finds events, decides which ones belong on Espial, and saves them to Supabase. The website only reads what it saves. You run it by hand for now:

```bash
engine/.venv/bin/python engine/run.py --dry-run   # look, don't save
engine/.venv/bin/python engine/run.py             # save
```

## Sources

| Source                                                                 | What                                                                                                                                                                                       | Needs                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `northeastern`, `massart`, `suffolk`, `emmanuel`, `bu`, `mit`, `bc`    | College event calendars (`sources/localist.py`): concerts, gallery openings, talks                                                                                                         | Nothing: Localist's public interface has no key                                                                                                                                                                                                                                                                                                                                 |
| `downtownboston`, `fenwaycc`, `emersontheatres`, `blo`, `nec`, `snell` | Calendar feeds the organizations offer for subscribing (`sources/ical.py`): downtown shows and history sites, Fenway Community Center, Emerson Theatres, Boston Lyric Opera, Snell Library | Nothing. Addresses without coordinates are looked up once through OpenStreetMap's Nominatim (`geocode.py`, saved in `data/geocache.json`)                                                                                                                                                                                                                                       |
| `bpl`                                                                  | Boston Public Library: Central, West End and Chinatown branches (`sources/bpl.py`, its events RSS)                                                                                         | Nothing. Kids-only events are skipped                                                                                                                                                                                                                                                                                                                                           |
| `jambase`                                                              | Concerts (`sources/jambase.py`)                                                                                                                                                            | `JAMBASE_API_KEY` (free Developer plan, non-commercial: 1,000 requests a month, then $0.05 each). A run uses one or two; the engine counts them in `data/jambase-usage.json` and pauses JamBase at 800 a month, so it never costs money. The site's footer shows "Concert data powered by JamBase", and each event links to the ticket link JamBase gives, as its terms require |
| `ticketmaster`                                                         | Concerts, theatre and comedy (`sources/ticketmaster.py`)                                                                                                                                   | `TICKETMASTER_API_KEY`, which needs an approved application. Until then the report says "Not set up yet" and the run still succeeds                                                                                                                                                                                                                                             |

College calendars list every day of an exhibition and every session of a daily class, so three rules keep the timetable readable:

- **Gallery and museum shows become one exhibition.** A listing whose niche is Galleries or Museums, and that's all-day or runs 3 days or more, is saved once with `kind = 'exhibition'`. It's on view from its first day to its last, and the site shows it as "On view through Dec 20". The run's dates come from the event itself, so a show stays an exhibition to its last day. An exhibition's dates just update when they change; there's no "delayed" for a show.
- **Other all-day listings are skipped.** These are building hours, exam weeks and breaks. Openings and gallery talks are separate timed events, so they stay.
- **Other events listed 5 or more times in the dates searched are skipped,** as "repeats most days" (daily yoga, for example).

**Adding a college or museum whose calendar runs on Localist** (its address answers at `/api/2/events`) takes two lines:

1. add a `Calendar("name", "calendar.example.edu")` line to `CALENDARS` in `sources/localist.py`;
2. add `name: 'Example’s calendar'` to `src/lib/sources.js`, for the "View on …" link.

## How an event gets onto the site

Every event goes through the same steps, whichever site it came from:

1. **Fetch** (`sources/`): each source asks its own API for events starting in the next 30 days and turns each one into a **standard candidate**, a plain dict described at the top of `sources/__init__.py`. This is the only step that knows about a particular source.
2. **Judge** (`pipeline.py`, `finish()`): an event is dropped, and the reason counted, if:
   - the source ruled it out (sports, parking passes, no announced time);
   - it starts outside the dates searched;
   - its name has a skip-word (`filters.py`: school business, careers, online-only, for kids);
   - it fits no niche (`niches.py` guesses from keywords, unless the source already knows);
   - it has no location, or is more than 1 km from every stop (`stops.py`).

   What's left becomes a database row, with the nearest stop, line, neighborhood and walking minutes filled in.

3. **Compare** (`changes.py`): each row is checked against the one saved last time, to spot changed plans (below).
4. **Save** (`database.py`): new events are added and saved ones updated in one step (an _upsert_), matched on `(source, source_id)`.
5. **Report** (`run.py`): what was fetched, kept, changed and skipped, for each source.

The niches and T stops come from `shared/niches.json` and `shared/stops.json`, the same files the website reads (`shared_data.py`). Limits such as how far ahead to look and how far from a stop to keep events are in `settings.py`.

## Running on a schedule

The engine can run by itself on this Mac at **7:00 and 19:00** every day, using macOS's own scheduler (launchd). If the Mac is asleep at those times, it runs when it wakes up.

```bash
engine/schedule/install.sh                          # turn it on
launchctl kickstart gui/$(id -u)/com.espial.engine  # run it right now
tail -n 40 engine/data/logs/engine.log              # the latest reports
engine/schedule/uninstall.sh                        # turn it off
```

Each scheduled run goes through `engine/schedule/run.sh`, which runs `run.py --retry`:
- **After waking:** Wi-Fi can take a minute to come back, so it waits up to 3 minutes for the database to answer before starting.
- **A failed source** gets one more try 10 minutes later.
- **If the run still fails,** a Mac notification says so ("2 sources failed. Details in engine/data/logs/engine.log.").
- **The log** is moved to `engine.log.1` once it passes 1 MB.
- **After changing `run.sh` or `install.sh`,** run `install.sh` again.

- **Reports:** each run's report is added to `engine/data/logs/engine.log`, which git ignores.
  Each source's report is also saved in the database (`engine_runs`, migration 0015) for the site's `/admin` page, dry runs included and marked as such. If that fails, the run still counts and the report ends with a note.
- **Moving the repo:** run `install.sh` again, because the job remembers where the repo is.

## Changed plans

The yellow alerts on the site come from four columns: `change_type`, `change_new_start`, `change_new_venue`, and the original `start_at`/`venue`.

| The source now says                             | Saved as                                                                  |
| ----------------------------------------------- | ------------------------------------------------------------------------- |
| Cancelled                                       | `cancelled`                                                               |
| Postponed (no new date)                         | `postponed`                                                               |
| A start time 1 minute or more from the original | `delayed` or `early`, with `change_new_start`                             |
| A different venue name                          | `detour`, with `change_new_venue`. The pin and walk move to the new place |
| The original plan again                         | the alert is cleared                                                      |

- **The first time and venue stay saved.** That's how the site can show the old time crossed out next to "Delayed: now 9 PM".
- **Off when first seen:** an event that's already cancelled or postponed the first time the engine sees it isn't saved at all.
- **Taken-down events:** colleges usually cancel an event by deleting it. Sources that list every event in the dates searched (`LISTS_EVERYTHING`, true for the college calendars) are checked after each run. A saved, upcoming event that's missing from the listing entirely is marked `cancelled` and reported as "Gone from the source". An event that's still listed but now filtered out is left alone, and one that comes back is restored.
  - **A broken listing isn't a wave of cancellations.** If a source lists nothing at all, or at least 5 of its upcoming events (and more than 30%) vanish at once, nothing is cancelled. The report says "Skipped the cancel check" and why, and the next run looks again. Ticketmaster isn't checked this way yet; it marks its own cancellations.

## Setup

1. **Python 3.10 or newer.** This Mac has 3.13 (`python3.13`); the default `python3` (3.9) is too old.
2. **Make a virtual environment** (a private folder of packages, so nothing else on the computer changes) and install the engine's packages:
   ```bash
   python3.13 -m venv engine/.venv
   engine/.venv/bin/pip install -r engine/requirements.txt
   ```
3. **Add the keys.** Copy `engine/.env.example` to `engine/.env` and fill it in. `engine/.env` is ignored by git.
   - **`SUPABASE_URL`:** the same project URL the website uses.
   - **`SUPABASE_SECRET_KEY`:** Supabase → Project Settings → API Keys → the **secret** key (`sb_secret_…`, or the older `service_role` key). It can change anything in the database, so it never goes in the website, in git, or in a message.
   - **`TICKETMASTER_API_KEY`** (optional): developer.ticketmaster.com → My Apps → **Consumer Key**. It's free, but Ticketmaster has to approve your application first. It allows 5,000 requests a day, and a run usually uses 5 to 15. Leave it blank until then.

   Check them with `engine/.venv/bin/python engine/settings.py`, which prints only Set or Missing, never the keys.

## Running

```bash
engine/.venv/bin/python engine/run.py --dry-run                      # everything except saving
engine/.venv/bin/python engine/run.py                                # save
engine/.venv/bin/python engine/run.py --source northeastern          # one source only
```

- **Dry run first.** Read its report before saving. A dry run works with no keys at all: without Supabase it can't tell new events from saved ones, so it counts them all as new.
- **Failures:** if one source fails, its report says why and the others still run. The program then ends with exit code 1, which `run.sh` turns into a notification.
- **The database is checked first:** if it's missing a column the engine saves (a new migration not run yet), the run stops with one line saying so, instead of every source failing.
- **Old events are deleted:** after a full, real run, the engine deletes its own events that ended more than 90 days ago (or started then, with no end time). Ticketmaster's go as soon as they're over, as its terms ask. Events people posted are never deleted.
- **Photo copies:** for sources with `KEEP_IMAGE_COPIES` (JamBase, whose terms ask a public site not to load their images), each photo is downloaded once into Supabase Storage (the `event-images` bucket, migration 0020), and the event points at the copy (`images.py`). A photo that can't be copied is dropped, so the site shows a poster. Copies no event uses any more are deleted after each full run. Dry runs copy nothing.
- **Only web links are kept:** a `source_url` or `image_url` that isn't `http(s)://` is dropped.
- **Seed rows are safe:** the engine only touches rows from its own sources, never the sample events (`source = 'seed'`).

## Adding a source

0. **Read its terms first.** Only official APIs and feeds published to be used (never scraping). Note what it asks for (credit, links back, how long you may keep its data, takedowns) and add a row to "Data sources and terms" in the main `README.md`.
1. **Write the source.** Create `engine/sources/<name>.py` with:
   - `NAME`: the value saved in `events.source`, such as `"eventbrite"`;
   - `fetch(start, end)`: returns a list of standard candidates (see `sources/__init__.py` for every field). Use the source's own categories for `niche` when it has them, set `status` when it says an event is cancelled or postponed, and set `skip` with a reason for things that aren't events.
2. **Register it:** add it to `SOURCES` in `sources/__init__.py`.
3. **Test it:** add `engine/tests/test_<name>.py` with a saved sample answer in `engine/tests/fixtures/`, so the tests never use the network. `test_ticketmaster.py` is a model.
4. **Add its keys,** if any, to `settings.py` and `.env.example`.
5. **Give the site a label:** add a "View on …" label in `src/lib/sources.js`.

Judging, change detection, saving and the report need no changes.

## Tests

```bash
engine/.venv/bin/pytest engine
```

The tests never use the network or the real database. Sources are tested with saved sample answers, and saving with a pretend database (`tests/fake_supabase.py`).
