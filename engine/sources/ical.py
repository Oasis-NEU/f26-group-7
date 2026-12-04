"""Calendars published as iCal subscription feeds (.ics).

Many organizations offer one on purpose, as a "Subscribe" or "Export
events" link on their calendar page, for people and apps to follow: the
WordPress "The Events Calendar" plugin (?ical=1), LibCal, LiveWhale,
Trumba and others all make them. Only add a feed the organization itself
offers, and note where it's offered.

Each feed is its own source here, so the run report lists them separately
and one feed being down doesn't affect the others. To add one, add a line
to FEEDS (and a "View on ..." label in src/lib/sources.js).
"""

import html
import re
from collections import Counter
from datetime import date, datetime
from zoneinfo import ZoneInfo

import icalendar
import recurring_ical_events
import requests

import geocode as geocoding
from venues import locate

BOSTON = ZoneInfo("America/New_York")
USER_AGENT = "Espial event engine (student project; github.com/Oasis-NEU/f26-group-7)"

# A title listed this many times in the dates searched is ongoing (daily
# tours, weekly classes), not a one-off: skipped, like the colleges' repeats.
REPEATS = 5

TAGS = re.compile(r"<[^>]+>")


def _text(value):
    """Plain text from an iCal value: no HTML tags or entities."""
    if value is None:
        return None
    text = html.unescape(TAGS.sub(" ", str(value)))
    return re.sub(r"\s+", " ", text).strip() or None


def _categories(event):
    """The feed's own categories ("Art & Culture"), as a list of text."""
    value = event.get("CATEGORIES")
    if value is None:
        return []
    groups = value if isinstance(value, list) else [value]
    return [str(name) for group in groups for name in getattr(group, "cats", [group])]


def _image(event):
    """The first picture: the newer IMAGE field (Trumba feeds), else an
    attached picture (ATTACH)."""
    image = event.get("IMAGE")
    for picture in image if isinstance(image, list) else [image]:
        if picture is not None and str(picture).startswith("http"):
            return str(picture)
    value = event.get("ATTACH")
    for attachment in value if isinstance(value, list) else [value]:
        if attachment is None:
            continue
        url = str(attachment)
        kind = getattr(attachment, "params", {}).get("FMTTYPE", "")
        if url.startswith("http") and (kind.startswith("image/") or re.search(r"\.(jpe?g|png|webp|gif)$", url, re.I)):
            return url
    return None


def _when(value):
    """(moment with a time zone, all_day). Floating times (no zone) are
    Boston's, since these are Boston organizations."""
    if value is None:
        return None, False
    if isinstance(value, datetime):
        return (value if value.tzinfo else value.replace(tzinfo=BOSTON)), False
    if isinstance(value, date):
        return datetime(value.year, value.month, value.day, tzinfo=BOSTON), True
    return None, False


def _place(location):
    """(venue, address) from a LOCATION line like "Emerson Colonial Theatre,
    106 Boylston Street, Boston, MA, 02116, United States"."""
    if not location:
        return None, None
    first, _, rest = location.partition(",")
    if geocoding.looks_like_address(first) or not rest:
        return (None, location) if geocoding.looks_like_address(location) else (location, None)
    return first.strip(), rest.strip()


def _status(event, title):
    words = f"{event.get('STATUS') or ''} {title or ''}".lower()
    if re.search(r"\bcancell?ed\b", words):
        return "cancelled"
    if re.search(r"\bpostponed\b", words):
        return "postponed"
    return None


class Feed:
    """One organization's iCal feed, as a source."""

    # Exports often list only the next few dozen events, so an event that's
    # missing hasn't necessarily been taken down (see run.py).
    LISTS_EVERYTHING = False

    def __init__(self, name, url, home=None):
        self.NAME = name  # saved in events.source; also keys the site's link label
        self.url = url
        # (lat, lng) of the organization's own building, for events whose
        # LOCATION doesn't say where (a community center's own rooms).
        self.home = home

    def __repr__(self):
        return f"Feed({self.NAME!r})"

    def fetch(self, start, end, get=requests.get, geocode=geocoding.geocode):
        """Every event between start and end, as standard candidates. `get`
        and `geocode` are swapped out in tests."""
        host = re.sub(r"^https?://([^/]+).*", r"\1", self.url)
        try:
            response = get(self.url, headers={"User-Agent": USER_AGENT}, timeout=40)
        except requests.RequestException as error:
            raise RuntimeError(f"couldn't reach {host} ({type(error).__name__})") from None
        if not response.ok:
            raise RuntimeError(f"{host} answered {response.status_code} {response.reason}")
        try:
            calendar = icalendar.Calendar.from_ical(response.content)
        except ValueError:
            raise RuntimeError(f"{host} didn't send a calendar") from None

        # Events that repeat by a rule share one UID, so each date gets its
        # own id; one-off events keep theirs, so a moved time is a change.
        series = {str(event.get("UID")) for event in calendar.walk("VEVENT") if "RRULE" in event}
        events = recurring_ical_events.of(calendar).between(start, end)
        titles = Counter(_text(event.get("SUMMARY")) for event in events)
        return [self.to_candidate(event, series, titles, geocode) for event in events]

    def to_candidate(self, event, series, titles, geocode):
        title = _text(event.get("SUMMARY")) or ""
        description = _text(event.get("DESCRIPTION"))
        starts, all_day = _when(event.decoded("DTSTART", None))
        ends, _ = _when(event.decoded("DTEND", None)) if "DTEND" in event else (None, False)
        # "Jordan Hall; https://…/streaming": the place, without the
        # livestream link some calendars add after it.
        location = _text(event.get("LOCATION"))
        if location:
            location = location.split(";")[0].strip() or None
        venue, address = _place(location)
        categories = _categories(event)

        lat = lng = None
        if event.get("GEO") is not None:
            geo = event.get("GEO")
            lat, lng = float(geo.latitude), float(geo.longitude)
        if lat is None:
            spot = locate(venue, address) or (geocode(address) if address else None)
            if spot is None and self.home:
                spot = self.home  # the organization's own building
            if spot:
                lat, lng = spot

        skip = None
        if all_day:
            skip = "all-day listing (exhibitions, opening hours)"
        elif titles[title] >= REPEATS:
            skip = "repeats most days"
        elif location and "sign in" in location.lower():
            skip = "only for members"

        uid = str(event.get("UID") or f"{title}@{starts}")
        source_id = f"{uid}@{starts.date().isoformat()}" if uid in series and starts else uid

        return {
            "title": title,
            # The title, the feed's categories, the place, then (as a last
            # resort) the start of the description: the first that says
            # something decides the niche.
            "texts": [title, *categories, location, (description or "")[:300]],
            "start_at": starts.isoformat() if starts else None,
            "ends_at": ends.isoformat() if ends and not all_day else None,
            "venue": venue,
            "address": address,
            "lat": lat,
            "lng": lng,
            "description": (description or "")[:1000] or None,
            "image_url": _image(event),
            "status": _status(event, title),
            "skip": skip,
            "source": self.NAME,
            "source_id": source_id[:200],
            "source_url": _text(event.get("URL")) or _text(event.get("X-TRUMBA-LINK")),
        }


# Each feed is offered on the organization's own site (noted beside it).
FEEDS = [
    # "Export Events" on downtownboston.org: many downtown venues' shows.
    Feed("downtownboston", "https://www.downtownboston.org/event/?ical=1"),
    # "Export Events" on fenwaycommunitycenter.org; their rooms are at
    # 1282 Boylston St (coordinates from OpenStreetMap).
    Feed(
        "fenwaycc",
        "https://fenwaycommunitycenter.org/calendar/?ical=1",
        home=(42.3444895, -71.0970163),
    ),
    # The webcal "Subscribe" link on emersontheatres.org (ArtsEmerson, Emerson Stage).
    Feed("emersontheatres", "https://emersontheatres.org/?post_type=tribe_events&ical=1&eventDisplay=list"),
    # "Export Events" on blo.org (Boston Lyric Opera).
    Feed("blo", "https://blo.org/events/?ical=1"),
    # "Subscribe" on NEC's Jordan Hall events page (Trumba): concerts in
    # Jordan Hall and NEC's other halls, all at 290 Huntington Ave.
    Feed(
        "nec",
        "https://www.trumba.com/calendars/nec.ics",
        home=(42.3411623, -71.0860749),  # NEC (OpenStreetMap)
    ),
    # "Subscribe" on Northeastern Library's LibCal calendar (Snell Library).
    Feed(
        "snell",
        "https://northeastern.libcal.com/ical_subscribe.php?src=p&cid=7006",
        home=(42.3383338, -71.0879416),  # Snell Library (OpenStreetMap)
    ),
]
# Tried and left out (December 2026): Emerson College's main calendar (almost
# all all-day or members-only listings), Harvard's Countway Library, Tufts
# School of Medicine and Wentworth (research workshops, holidays, exams).
