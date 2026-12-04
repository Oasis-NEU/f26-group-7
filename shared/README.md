# Shared lists

The lists the website and the engine both use, so they can't drift apart:

| File          | What it holds                                                                                                                                                                                                                                          | Read by                                                              |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| `niches.json` | The 15 niches, in the order the site shows them                                                                                                                                                                                                        | `src/lib/niches.js`, `engine/shared_data.py`                         |
| `stops.json`  | Every subway station Espial covers (about 124): name, its badge line, every line it's on, its area (a Boston neighborhood, or the town), and where it is (`lat`, `lng`). Built from the MBTA's API by `npm run fetch-stops` (`scripts/fetch-stops.js`) | `src/lib/stops.js`, `engine/shared_data.py` (then `engine/stops.py`) |

**Changing a niche or a line** also needs a migration: the database only
accepts the niches and lines its rules list (see
`supabase/migrations/0018_sports_talks_featured.sql`, the latest). Add a migration, change the
file here, then run `npm run check` and `engine/.venv/bin/pytest engine`.

**When the MBTA opens or renames a station,** run `npm run fetch-stops`:
it rebuilds `stops.json`, keeping every existing station's badge and
area. The site's map and menus, the walking distances and the engine's
"is this near a station?" all read it.
