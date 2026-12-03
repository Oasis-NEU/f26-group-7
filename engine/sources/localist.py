"""College event calendars that run on Localist.

Many colleges publish their public events through Localist, which offers an
open interface for reading them (no key or sign-up):
https://developer.localist.com/doc/api

Each college is its own source here, so the run report lists them
separately and one calendar being down doesn't affect the others. To add a
college (or a museum) whose calendar runs on Localist, add one line to
CALENDARS and give it a "View on ..." label in src/lib/sources.js.
"""

import re
import time
from collections import Counter
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import requests

from niches import guess_niche

BOSTON = ZoneInfo("America/New_York")

PAGE_SIZE = 100  # Localist's largest page
PAUSE_SECONDS = 0.25  # a short wait between pages, to be polite

# An event listed this many times in the dates searched (a museum show
# listed daily, a daily yoga class) is ongoing, not a one-off: skipped, so
# it doesn't fill the timetable with copies.
REPEATS = 5

# A gallery or museum listing that's all-day, or whose run spans this many
# days or more, is an exhibition: saved once, as on view from its first day
# to its last. The run's dates come from the event itself, so a show stays
# an exhibition to its final day, however few days are left to list.
EXHIBITION_NICHES = {"Galleries", "Museums"}
EXHIBITION_DAYS = 3

DOLLARS = re.compile(r"\$\s*(\d+(?:\.\d{1,2})?)")


class Calendar:
    """One college's Localist calendar, as a source."""

    # Every page of the dates searched is read, so an event missing from the
    # listing has really been taken down (see run.py).
    LISTS_EVERYTHING = True

    def __init__(self, name, address):
        self.NAME = name  # saved in events.source; also keys the site's link label
        self.address = address

    def __repr__(self):
        return f"Calendar({self.NAME!r})"

    def fetch(self, start, end, get=requests.get, pause=time.sleep):
        """Every listing starting between start and end, as standard
        candidates. `get` and `pause` are swapped out in tests."""
        entries = []
        page = 1
        while True:
            if page > 1:
                pause(PAUSE_SECONDS)
            data = self._get_page(get, page, start, end)
            entries += [item["event"] for item in data.get("events", [])]
            if page >= (data.get("page") or {}).get("total", 0):
                break
            page += 1

        # How many times each event is listed, to spot daily repeats.
        listings = Counter(entry["id"] for entry in entries)
        candidates = []
        exhibitions = set()
        for entry in entries:
            if is_exhibition(entry):
                # One row for the whole run, however many days are listed.
                if entry["id"] not in exhibitions:
                    exhibitions.add(entry["id"])
                    candidates.append(to_exhibition(self.NAME, entry))
            else:
                candidates.append(to_candidate(self.NAME, entry, listings[entry["id"]]))
        return candidates

    def _get_page(self, get, page, start, end):
        first_day = start.astimezone(BOSTON).date()
        days = (end.astimezone(BOSTON).date() - first_day).days + 1
        params = {"start": first_day.isoformat(), "days": days, "pp": PAGE_SIZE, "page": page}
        try:
            response = get(f"https://{self.address}/api/2/events", params=params, timeout=30)
        except requests.RequestException as error:
            raise RuntimeError(f"couldn't reach {self.address} ({type(error).__name__})") from None
        if not response.ok:
            raise RuntimeError(f"{self.address} answered {response.status_code} {response.reason}")
        return response.json()


CALENDARS = [
    Calendar("northeastern", "calendar.northeastern.edu"),  # Fenway
    Calendar("massart", "calendar.massart.edu"),  # Fenway
    Calendar("suffolk", "events.suffolk.edu"),  # downtown
    Calendar("emmanuel", "events.emmanuel.edu"),  # Longwood
    Calendar("bu", "butodayevents.bu.edu"),  # Kenmore
]


def _number(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _prices(entry):
    """(price_min, price_max) in dollars: 0 when free, the dollar amounts in
    the price text ("$5 students, $10 general"), or unknown."""
    text = entry.get("ticket_cost") or ""
    if entry.get("free") or re.match(r"\s*free\b", text, re.IGNORECASE):
        return 0, 0
    amounts = [float(amount) for amount in DOLLARS.findall(text)]
    if not amounts:
        return None, None
    return min(amounts), max(amounts)


def _status(entry):
    """Cancelled or postponed, whether the calendar says so in its status or
    only in the title ("CANCELED: Jazz night")."""
    words = f"{entry.get('status') or ''} {entry.get('title') or ''}".lower()
    if re.search(r"\bcancell?ed\b", words):
        return "cancelled"
    if re.search(r"\bpostponed\b", words):
        return "postponed"
    return None


def _texts(entry):
    """The title, the place and the college's own event types: "Exhibition"
    suggests Galleries, "Admissions Event" trips the skip-words."""
    types = [kind["name"] for kind in (entry.get("filters") or {}).get("event_types", [])]
    return [entry.get("title"), entry.get("location_name"), *types]


def _run(entry):
    """(first day, last day) of the event's whole run, as dates."""
    first = date.fromisoformat(entry["first_date"])
    last = date.fromisoformat(entry.get("last_date") or entry["first_date"])
    return first, last


def is_exhibition(entry):
    """A gallery or museum show on view for days: all-day, or running for
    EXHIBITION_DAYS days or more."""
    if entry.get("experience") == "virtual" or not entry.get("first_date"):
        return False
    instance = entry["event_instances"][0]["event_instance"]
    first, last = _run(entry)
    long_run = (last - first).days + 1 >= EXHIBITION_DAYS
    return (instance.get("all_day") or long_run) and guess_niche(*_texts(entry)) in EXHIBITION_NICHES


def _boston_midnight(day):
    return datetime(day.year, day.month, day.day, tzinfo=BOSTON).isoformat()


def to_exhibition(source, entry):
    """A whole exhibition as one standard candidate, on view from the start
    of its first day to the end of its last (ends_at is the day after)."""
    first, last = _run(entry)
    candidate = to_candidate(source, entry)
    return {
        **candidate,
        "kind": "exhibition",
        "start_at": _boston_midnight(first),
        "ends_at": _boston_midnight(last + timedelta(days=1)),
        "niche": guess_niche(*_texts(entry)),
        "skip": None,
        # The event's id, not one day's listing: one row for the whole run.
        "source_id": f"event-{entry['id']}",
    }


def _skip(entry, instance, listings):
    if entry.get("experience") == "virtual":
        return "online only"
    if instance.get("all_day"):
        return "all-day listing (exhibitions, opening hours)"
    if listings >= REPEATS:
        return "repeats most days"
    return None


def to_candidate(source, entry, listings=1):
    """One Localist listing (one date of an event) as a standard candidate.
    `listings` is how many times its event is listed in the dates searched."""
    instance = entry["event_instances"][0]["event_instance"]
    geo = entry.get("geo") or {}
    price_min, price_max = _prices(entry)
    description = (entry.get("description_text") or "").strip()

    return {
        "title": entry.get("title") or "",
        "texts": _texts(entry),
        "start_at": instance.get("start"),
        "ends_at": instance.get("end"),
        "venue": entry.get("location_name"),
        "address": entry.get("address"),
        "lat": _number(geo.get("latitude")),
        "lng": _number(geo.get("longitude")),
        "description": description[:1000] or None,
        "image_url": entry.get("photo_url"),
        "price_min": price_min,
        "price_max": price_max,
        "status": _status(entry),
        "skip": _skip(entry, instance, listings),
        "source": source,
        # One row per date: each listing has its own id.
        "source_id": str(instance["id"]),
        "source_url": entry.get("localist_url"),
    }

