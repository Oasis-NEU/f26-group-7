"""Ticketmaster's Discovery API: concerts, theatre, comedy and more.

https://developer.ticketmaster.com/products-and-docs/apis/discovery-api/v2/
Needs TICKETMASTER_API_KEY in engine/.env (free: developer.ticketmaster.com
-> My Apps -> Consumer Key). Ticketmaster allows 5 requests a second and
5,000 a day; a run usually uses 5 to 15.
"""

import re
import time
from datetime import timedelta, timezone

import requests

import settings

from . import NotSetUp

NAME = "ticketmaster"

API = "https://app.ticketmaster.com/discovery/v2/events.json"

# Halfway between Fenway and downtown (42.3480, -71.0790), written as a
# geohash: a short code for a spot on the map, which is how Ticketmaster
# wants it ("latlong" is deprecated). Two miles from here reaches every
# stop; the engine then keeps only events near one of them.
GEOPOINT = "drt2yt1"
# Reaches every subway station from there (Braintree, Riverside and
# Alewife are the farthest, about 9 to 10 miles).
RADIUS_MILES = 11

PAGE_SIZE = 100
# Ticketmaster won't give anything past the 1,000th result of a search,
# and it lists every performance of a show separately, so a month of
# events could pass that. Searching a week at a time keeps well under it.
MAX_RESULTS = 1000
WINDOW = timedelta(days=7)
# A short wait between pages, to stay well under 5 requests a second.
PAUSE_SECONDS = 0.25

# Ticketmaster's own categories -> our niches. Its "segment" is the broad
# kind (Music, Sports, Arts & Theatre...) and its "genre" the narrower one.
SEGMENT_NICHES = {
    "Music": "Live music",
    "Film": "Film",
}
ARTS_GENRE_NICHES = {
    "Theatre": "Stage",
    "Comedy": "Stage",
    "Dance": "Stage",
    "Opera": "Stage",
    "Performance Art": "Stage",
    "Magic & Illusion": "Stage",
    "Circus & Specialty Acts": "Stage",
    "Puppetry": "Stage",
    "Variety": "Stage",
    "Spectacular": "Stage",
    "Classical": "Live music",
    "Fine Art": "Galleries",
    "Literary": "Books",
}

# Ticketmaster lists parking passes and ticket add-ons as events.
NOT_AN_EVENT = re.compile(r"\bparking\b|\badd-?on\b|\bupgrade\b", re.IGNORECASE)


def _api_time(moment):
    """Ticketmaster wants UTC with no fractions of a second: 2026-11-23T05:00:00Z."""
    return moment.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _get_page(get, page, start, end):
    params = {
        "apikey": settings.TICKETMASTER_API_KEY,
        "geoPoint": GEOPOINT,
        "radius": RADIUS_MILES,
        "unit": "miles",
        "startDateTime": _api_time(start),
        "endDateTime": _api_time(end),
        "includeTBA": "no",
        "includeTBD": "no",
        "sort": "date,asc",
        "size": PAGE_SIZE,
        "page": page,
    }
    # The key is part of the web address, and requests' own error messages
    # print the address. Reword errors so the key never ends up in a report.
    try:
        response = get(API, params=params, timeout=30)
    except requests.RequestException as error:
        raise RuntimeError(f"couldn't reach Ticketmaster ({type(error).__name__})") from None
    if response.status_code == 401:
        raise RuntimeError("Ticketmaster refused the key; check TICKETMASTER_API_KEY")
    if not response.ok:
        raise RuntimeError(f"Ticketmaster answered {response.status_code} {response.reason}")
    return response.json()


def fetch(start, end, get=requests.get, pause=time.sleep):
    """Every Ticketmaster event near our stops starting between start and
    end, as standard candidates. `get` and `pause` are swapped out in tests,
    so they never use the network or wait."""
    if not settings.TICKETMASTER_API_KEY:
        raise NotSetUp("TICKETMASTER_API_KEY isn't in engine/.env yet")

    candidates = []
    requests_made = 0
    for window_start, window_end in windows(start, end):
        page = 0
        while True:
            if requests_made:
                pause(PAUSE_SECONDS)
            data = _get_page(get, page, window_start, window_end)
            requests_made += 1
            events = data.get("_embedded", {}).get("events", [])
            candidates += [to_candidate(event) for event in events]

            page += 1
            total_pages = data.get("page", {}).get("totalPages", 0)
            if page >= total_pages or (page + 1) * PAGE_SIZE > MAX_RESULTS:
                break
    # An event right on the edge of two weeks can come back twice;
    # finish() keeps one.
    return candidates


def windows(start, end):
    """The time from start to end, cut into weeks: (from, to) pairs that
    meet exactly, with no gaps and no overlaps."""
    while start < end:
        stop = min(start + WINDOW, end)
        yield start, stop
        start = stop


def _classification(event):
    """(segment, genre, subgenre) names from Ticketmaster's main category."""
    found = event.get("classifications") or [{}]
    main = next((c for c in found if c.get("primary")), found[0])

    def name(part):
        value = (main.get(part) or {}).get("name")
        return None if value in (None, "Undefined") else value

    return name("segment"), name("genre"), name("subGenre")


def _niche_and_skip(segment, genre):
    if segment == "Sports":
        return None, "sports"
    if genre == "Children's Theatre":
        return None, "for kids"
    if segment == "Arts & Theatre":
        return ARTS_GENRE_NICHES.get(genre), None
    # Anything else is guessed from its name.
    return SEGMENT_NICHES.get(segment), None


def _start(event):
    """The start time, or None when it hasn't been announced."""
    start = (event.get("dates") or {}).get("start") or {}
    unsure = any(start.get(flag) for flag in ("dateTBD", "dateTBA", "timeTBA", "noSpecificTime"))
    return None if unsure else start.get("dateTime")


def _address(venue):
    address = venue.get("address") or {}
    city = (venue.get("city") or {}).get("name")
    state = (venue.get("state") or {}).get("stateCode")
    place = " ".join(part for part in (state, venue.get("postalCode")) if part)
    parts = [address.get("line1"), city, place]
    return ", ".join(part for part in parts if part) or None


def _location(venue):
    location = venue.get("location") or {}
    try:
        return float(location["latitude"]), float(location["longitude"])
    except (KeyError, TypeError, ValueError):
        return None, None


def _prices(event):
    """The ticket price range in dollars. Ticketmaster can list the price
    both without and with fees; use the "standard" one (without fees) when
    there is one, so the two are never mixed."""
    ranges = [r for r in event.get("priceRanges") or [] if r.get("currency", "USD") == "USD"]
    standard = [r for r in ranges if r.get("type") == "standard"]
    ranges = standard or ranges
    lows = [r["min"] for r in ranges if r.get("min") is not None]
    highs = [r["max"] for r in ranges if r.get("max") is not None]
    return (min(lows) if lows else None), (max(highs) if highs else None)


def _image(event):
    """The widest picture, preferring the 4:3 shape the event page uses.
    Ticketmaster's generic stand-in pictures ("fallback") are skipped."""
    images = [i for i in event.get("images") or [] if i.get("url") and not i.get("fallback")]
    for ratio in ("4_3", "3_2", "16_9"):
        shaped = [i for i in images if i.get("ratio") == ratio]
        if shaped:
            return max(shaped, key=lambda i: i.get("width") or 0)["url"]
    return images[0]["url"] if images else None


STATUSES = {"cancelled": "cancelled", "postponed": "postponed"}


def to_candidate(event):
    """One event from Ticketmaster's answer, as a standard candidate."""
    title = event.get("name") or ""
    segment, genre, subgenre = _classification(event)
    niche, skip = _niche_and_skip(segment, genre)
    start = _start(event)
    if start is None:
        skip = "date or time not announced"
    elif NOT_AN_EVENT.search(title):
        skip = "parking pass or add-on"

    venue = ((event.get("_embedded") or {}).get("venues") or [{}])[0]
    lat, lng = _location(venue)
    price_min, price_max = _prices(event)
    dates = event.get("dates") or {}

    return {
        "title": title,
        # Only the name and categories: Ticketmaster's notes mention things
        # like "Visa presale" and "children under 2", which would trip the
        # skip-words meant for school calendars.
        "texts": [title, segment, genre, subgenre],
        "start_at": start,
        "ends_at": (dates.get("end") or {}).get("dateTime"),
        "venue": venue.get("name"),
        "address": _address(venue),
        "lat": lat,
        "lng": lng,
        "description": event.get("description") or event.get("info"),
        "image_url": _image(event),
        "price_min": price_min,
        "price_max": price_max,
        "adults_only": bool((event.get("ageRestrictions") or {}).get("legalAgeEnforced")),
        "niche": niche,
        "status": STATUSES.get((dates.get("status") or {}).get("code")),
        "skip": skip,
        "source": NAME,
        "source_id": event["id"],
        "source_url": event.get("url"),
    }
