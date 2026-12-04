"""JamBase's concert data (data.jambase.com), on its free non-commercial
Developer plan.

Needs JAMBASE_API_KEY in engine/.env. A run uses one or two requests of the
plan's 1,000 a month (twice-daily runs: about 60-120 a month). Requests past
1,000 cost money, so the engine counts them (data/jambase-usage.json) and
stops at MONTHLY_BUDGET: JamBase is then paused until the 1st, and the other
sources carry on. JamBase's attribution rules: show "Powered by
JamBase" (or "Concert data by JamBase") linked to jambase.com near the
data or in the footer, and link each event to the ticket link exactly as
the API returns it (or to its JamBase page when there's none). The site's
footer has the credit; source_url below is the ticket link.
https://data.jambase.com/api/docs/attribution
"""

import json
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import requests

import settings

from . import NotSetUp

NAME = "jambase"
# JamBase's terms: images belong to third parties, so a public site keeps
# its own copies instead of loading them from JamBase (images.py).
KEEP_IMAGE_COPIES = True
API = "https://api.data.jambase.com/v3/events"
USER_AGENT = "Espial event engine (student project; github.com/Oasis-NEU/f26-group-7)"

# JamBase's "Boston Area" metro (from /v3/geographies/metros): Boston,
# Cambridge, Somerville, Brookline and the rest, about 350 shows a month
# (4 requests a run). The engine keeps only shows near a T station.
BOSTON_METRO = "jambase:7"
PAGE_SIZE = 100
MAX_PAGES = 6

# Show times come without a time zone: they're the venue's own, Boston's.
BOSTON = ZoneInfo("America/New_York")

STATUS = {"cancelled": "cancelled", "postponed": "postponed"}

# Well under the free plan's 1,000 requests a month, so it never costs money.
MONTHLY_BUDGET = 800
USAGE_FILE = Path(__file__).resolve().parent.parent / "data" / "jambase-usage.json"


def _usage(month):
    """Requests made so far this month (month like "2026-12")."""
    try:
        saved = json.loads(USAGE_FILE.read_text(encoding="utf-8"))
    except (FileNotFoundError, ValueError):
        return 0
    return saved.get("requests", 0) if saved.get("month") == month else 0


def _count_request(month):
    used = _usage(month) + 1
    USAGE_FILE.parent.mkdir(parents=True, exist_ok=True)
    USAGE_FILE.write_text(json.dumps({"month": month, "requests": used}), encoding="utf-8")
    return used


def _start(text):
    """JamBase's "2026-12-04T20:00:00" (Boston time) with its time zone, or
    None for a date with no time."""
    if not text or "T" not in text:
        return None
    moment = datetime.fromisoformat(text)
    return moment if moment.tzinfo else moment.replace(tzinfo=BOSTON)


def to_candidate(event):
    """One JamBase event as a standard candidate."""
    place = event.get("location") or {}
    geo = place.get("geo") or {}
    address = place.get("address") or {}
    offers = [o for o in event.get("offers") or [] if o.get("url")]
    starts = _start(event.get("startDate"))
    free = event.get("isAccessibleForFree")
    return {
        "title": event.get("name") or "",
        "texts": [event.get("name"), place.get("name")],
        "start_at": starts.isoformat() if starts else None,
        "ends_at": None,
        "venue": place.get("name"),
        "address": ", ".join(
            p for p in (address.get("streetAddress"), address.get("addressLocality"), address.get("postalCode")) if p
        )
        or None,
        "lat": geo.get("latitude"),
        "lng": geo.get("longitude"),
        "description": None,
        "image_url": event.get("image"),
        "price_min": 0 if free else None,
        "price_max": 0 if free else None,
        "niche": "Live music",
        "status": STATUS.get(event.get("eventStatus")),
        "skip": None if starts else "no start time",
        "source": NAME,
        "source_id": event.get("identifier"),
        # The ticket link exactly as JamBase gives it, else JamBase's page.
        "source_url": offers[0]["url"] if offers else event.get("url"),
    }


def fetch(start, end, get=requests.get, today=None):
    if not settings.JAMBASE_API_KEY:
        raise NotSetUp("JAMBASE_API_KEY isn't in engine/.env yet")
    month = (today or datetime.now(BOSTON)).strftime("%Y-%m")
    headers = {"Authorization": f"Bearer {settings.JAMBASE_API_KEY}", "User-Agent": USER_AGENT}
    candidates = []
    for page in range(1, MAX_PAGES + 1):
        if _usage(month) >= MONTHLY_BUDGET:
            raise NotSetUp(
                f"paused until the 1st: {MONTHLY_BUDGET} JamBase requests used this month "
                "(the free plan's limit is 1,000)"
            )
        _count_request(month)
        params = {
            "geoMetroId": BOSTON_METRO,
            "eventDateFrom": start.astimezone(BOSTON).date().isoformat(),
            "eventDateTo": end.astimezone(BOSTON).date().isoformat(),
            "perPage": PAGE_SIZE,
            "page": page,
        }
        try:
            response = get(API, params=params, headers=headers, timeout=90)
        except requests.RequestException as error:
            raise RuntimeError(f"couldn't reach JamBase ({type(error).__name__})") from None
        if response.status_code in (401, 403):
            # A key that stops working (most likely a trial that ended) is
            # a note in the report, not a failure every run.
            raise NotSetUp("JamBase didn't accept the key (a trial may have ended); see data.jambase.com")
        if not response.ok:
            raise RuntimeError(f"JamBase answered {response.status_code} {response.reason}")
        data = response.json()
        candidates += [to_candidate(event) for event in data.get("events") or []]
        if not (data.get("pagination") or {}).get("nextPage"):
            break
    return candidates
