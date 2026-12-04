# Shared lists

The lists the website and the engine both use, so they can't drift apart:

| File | What it holds | Read by |
| --- | --- | --- |
| `niches.json` | The 15 niches, in the order the site shows them | `src/lib/niches.js`, `engine/shared_data.py` |
| `stops.json` | The 16 T stops Espial covers: name, line, area, and where it is (`lat`, `lng`) | `src/lib/stops.js`, `engine/shared_data.py` (then `engine/stops.py`) |

**Changing a niche or a line** also needs a migration: the database only
accepts the niches and lines its rules list (see
`supabase/migrations/0018_sports_talks_featured.sql`, the latest). Add a migration, change the
file here, then run `npm run check` and `engine/.venv/bin/pytest engine`.

**Adding a stop** needs only `stops.json`: the site's map, the walking
distances and the engine's "is this near a stop?" all read it.
