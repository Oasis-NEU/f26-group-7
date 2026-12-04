"""Boston Public Library events, from the RSS feed on its events page
(bpl.bibliocommons.com/v2/events -> "RSS feed").

BiblioCommons's terms allow using its RSS feeds, as long as each item
links back to the original (source_url is each event's own page). The
library's branches near our stops are read one at a time.
"""

import html
import re
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta

import requests

NAME = "bpl"
FEED = "https://gateway.bibliocommons.com/v2/libraries/bpl/rss/events"
USER_AGENT = "Espial event engine (student project; github.com/Oasis-NEU/f26-group-7)"

# Branches near our stops: (BiblioCommons location id, name).
BRANCHES = [(3, "Central Library"), (39, "West End"), (83, "Chinatown")]

PAGE_SIZE = 25  # the feed's own page size
MAX_PAGES = 12  # per branch: about two weeks of a busy branch
PAUSE_SECONDS = 1.0  # a short wait between pages, to be polite

ADULTS = {"All Adults", "Young Adults (Ages 20-34)", "College Students", "Older Adults", "Visitors"}
KIDS = re.compile(r"^(Children|Teens|Tweens|Babies|Families)")

TAGS = re.compile(r"<[^>]+>")


def _text(value):
    if not value:
        return None
    return re.sub(r"\s+", " ", html.unescape(TAGS.sub(" ", value))).strip() or None


def _local(tag):
    """A tag without its namespace: "{...}start_date" -> "start_date"."""
    return tag.rsplit("}", 1)[-1]


def _child(element, name):
    for child in element:
        if _local(child.tag) == name:
            return child
    return None


def _time(text):
    if not text:
        return None
    return datetime.fromisoformat(text.replace("Z", "+00:00"))


def to_candidate(item, branch):
    """One feed item as a standard candidate."""
    title = _text(_child(item, "title").text) or ""
    link = (_child(item, "link").text or "").strip()
    categories = [c.text.strip() for c in item if _local(c.tag) == "category" and c.text]
    starts = _time(getattr(_child(item, "start_date"), "text", None))
    ends = _time(getattr(_child(item, "end_date"), "text", None))
    place = _child(item, "location")

    def field(name):
        node = _child(place, name) if place is not None else None
        return node.text.strip() if node is not None and node.text else None

    lat, lng = field("latitude"), field("longitude")
    enclosure = _child(item, "enclosure")
    image = enclosure.get("url") if enclosure is not None else None

    skip = None
    if not any(c in ADULTS for c in categories) and any(KIDS.match(c) for c in categories):
        skip = "for kids or teens"

    # An exhibition runs for days or weeks: kept once, as on view.
    kind = "event"
    if "Exhibitions" in categories and starts and ends and ends - starts >= timedelta(days=2):
        kind = "exhibition"

    street = field("street")
    return {
        "title": title,
        "texts": [title, *categories],
        "start_at": starts.isoformat() if starts else None,
        "ends_at": ends.isoformat() if ends else None,
        "venue": f"Boston Public Library, {field('name') or branch}",
        "address": ", ".join(p for p in (street, field("city"), field("zip")) if p) or None,
        "lat": float(lat) if lat else None,
        "lng": float(lng) if lng else None,
        "description": (_text(getattr(_child(item, "description"), "text", None)) or "")[:1000] or None,
        "image_url": image.replace("http://", "https://", 1) if image else None,
        "price_min": 0,  # library events are free
        "price_max": 0,
        "kind": kind,
        # The library tags most adult programs "Featured Events", so it
        # isn't a highlight the way a college's "featured" is.
        "featured": False,
        "skip": skip,
        "source": NAME,
        "source_id": link.rstrip("/").rsplit("/", 1)[-1] or title,
        "source_url": link or None,
    }


def fetch(start, end, get=requests.get, pause=time.sleep):
    """Events at each nearby branch starting before `end` (pages run in
    date order), as standard candidates."""
    candidates = []
    first = True
    for location, branch in BRANCHES:
        for page in range(1, MAX_PAGES + 1):
            if not first:
                pause(PAUSE_SECONDS)
            first = False
            try:
                response = get(
                    FEED,
                    params={"page": page, "locations": location},
                    headers={"User-Agent": USER_AGENT},
                    timeout=40,
                )
            except requests.RequestException as error:
                raise RuntimeError(f"couldn't reach the library's feed ({type(error).__name__})") from None
            if not response.ok:
                raise RuntimeError(f"the library's feed answered {response.status_code} {response.reason}")
            items = [node for node in ET.fromstring(response.content).iter() if _local(node.tag) == "item"]
            page_items = [to_candidate(item, branch) for item in items]
            candidates += page_items
            starts = [_time(c["start_at"]) for c in page_items if c["start_at"]]
            if len(items) < PAGE_SIZE or (starts and max(starts) >= end):
                break
    return candidates


# Every page of a branch isn't read (MAX_PAGES), so a missing event may
# just be further out: not treated as taken down.
LISTS_EVERYTHING = False
