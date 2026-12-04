"""Street addresses -> map coordinates, through OpenStreetMap's Nominatim
search (https://nominatim.org), for sources that give an address but no
coordinates (most iCal feeds).

Nominatim's usage policy (https://operations.osmfoundation.org/policies/nominatim/)
asks for at most one request a second, an identifying User-Agent, and
saving answers instead of asking again. So every answer, found or not, is
kept in engine/data/geocache.json (not in git) and an address is only ever
looked up once. A normal run looks up a handful of new addresses at most.
Coordinates are © OpenStreetMap contributors (ODbL), credited in the README.
"""

import json
import re
import time
from pathlib import Path

import requests

CACHE_FILE = Path(__file__).resolve().parent / "data" / "geocache.json"
URL = "https://nominatim.openstreetmap.org/search"
USER_AGENT = "Espial event engine (student project; github.com/Oasis-NEU/f26-group-7)"
# Only answers in and around Boston (west, north, east, south), so "1 Main
# St" can't land in another state.
VIEWBOX = "-71.20,42.40,-70.99,42.30"
PAUSE_SECONDS = 1.1  # at most one request a second

_cache = None
_last_request = None


def _key(address):
    """The address, tidied for searching and so small differences share one
    cache entry: no unit or suite ("#123", "Suite 4"), no country, and a
    state cut short ("Boston, M, 02111") made whole."""
    text = re.sub(r"\s+", " ", address).strip().lower()
    text = re.sub(r",?\s*(united states|usa)$", "", text)
    text = re.sub(r"\s*(#|\b(suite|ste|unit|floor|fl|room|rm)\b\.?\s*)[\w-]+", "", text)
    text = re.sub(r",\s*m,", ", ma,", text)
    return re.sub(r"\s+,", ",", text).strip(" ,")


def looks_like_address(text):
    """True for a street address ("106 Boylston Street, Boston"), not just a
    room or a town ("Loretto Lounge", "MA")."""
    return bool(text) and bool(re.search(r"\b\d+[a-z]?\s+[a-z]", text, re.IGNORECASE))


def _load():
    global _cache
    if _cache is None:
        try:
            _cache = json.loads(CACHE_FILE.read_text(encoding="utf-8"))
        except (FileNotFoundError, ValueError):
            _cache = {}
    return _cache


def _save(cache):
    CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
    CACHE_FILE.write_text(json.dumps(cache, indent=1, sort_keys=True), encoding="utf-8")


def geocode(address, get=requests.get, pause=time.sleep, clock=time.monotonic):
    """(lat, lng) for a street address in or near Boston, or None. `get`,
    `pause` and `clock` are swapped out in tests."""
    global _last_request
    if not looks_like_address(address):
        return None
    key = _key(address)
    cache = _load()
    if key in cache:
        return tuple(cache[key]) if cache[key] else None

    if _last_request is not None:
        wait = PAUSE_SECONDS - (clock() - _last_request)
        if wait > 0:
            pause(wait)
    params = {
        "q": key,
        "format": "json",
        "limit": 1,
        "countrycodes": "us",
        "viewbox": VIEWBOX,
        "bounded": 1,
    }
    try:
        response = get(URL, params=params, headers={"User-Agent": USER_AGENT}, timeout=20)
        response.raise_for_status()
        hits = response.json()
    except (requests.RequestException, ValueError):
        return None  # Not saved: try again next run.
    finally:
        _last_request = clock()

    spot = (float(hits[0]["lat"]), float(hits[0]["lon"])) if hits else None
    cache[key] = list(spot) if spot else None
    _save(cache)
    return spot
