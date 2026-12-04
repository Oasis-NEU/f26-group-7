"""The steps every event goes through, whatever source it came from."""

from datetime import datetime

from filters import skip_reason
from niches import guess_niche
from stops import where


def _time(text):
    return datetime.fromisoformat(text) if text else None


def _clean(text):
    """Trimmed text, or None when there's nothing there."""
    if not text:
        return None
    return text.strip() or None


def _web_link(url):
    """The link if it's an ordinary web address (http or https), else None:
    a feed can't slip a javascript: or data: link onto a button."""
    if url and url.strip().lower().startswith(("https://", "http://")):
        return url.strip()
    return None


def _prices(event):
    """(price_min, price_max, is_free). All None when the price is unknown.
    With only one end known, it's used for both ("from $20" shows as $20)."""
    low, high = event.get("price_min"), event.get("price_max")
    if low is None and high is None:
        return None, None, None
    low = high if low is None else low
    high = low if high is None else high
    low, high = sorted((float(low), float(high)))
    return low, high, high == 0


def finish(candidates, start, end, skipped):
    """Turn a source's candidates into rows for the database.

    Each candidate is a standard dict (see sources/__init__.py) with the
    event's details, plus `texts` (words to judge it by). An event is kept
    only if it passes every check. `skipped` counts why the others were
    dropped.

    Every row has exactly the same columns, so they can be saved together.
    The site's own columns (going, status, submitted_by) are never included,
    so saving can't reset them.
    """
    rows = []
    seen = set()
    for event in candidates:
        # One row per event: saving the same event twice at once fails.
        if event["source_id"] in seen:
            skipped["listed twice"] += 1
            continue
        seen.add(event["source_id"])

        # The source itself can rule an event out, with a reason.
        if event.get("skip"):
            skipped[event["skip"]] += 1
            continue

        when = _time(event.get("start_at"))
        # Without a time zone, "7 PM" could be any city's 7 PM, and it can't
        # be compared with our dates. Skip that one event, not the source.
        if when is None or when.tzinfo is None:
            skipped["start time has no time zone"] += 1
            continue

        ends = _time(event.get("ends_at"))
        if ends is not None and (ends.tzinfo is None or ends <= when):
            ends = None  # The database only accepts an end after the start.

        # An exhibition counts if it's on view at any point in the dates
        # searched, even if it opened before them. Anything else must start
        # in them.
        kind = event.get("kind") or "event"
        if kind == "exhibition":
            if ends is None or ends <= start or when >= end:
                skipped["outside the dates searched"] += 1
                continue
        elif not start <= when < end:
            skipped["outside the dates searched"] += 1
            continue

        word = skip_reason(*event["texts"])
        if word:
            skipped[f'skip-word "{word}"'] += 1
            continue

        niche = event.get("niche") or guess_niche(*event["texts"])
        if niche is None:
            skipped["doesn't fit a niche"] += 1
            continue

        if event.get("lat") is None or event.get("lng") is None:
            skipped["no location"] += 1
            continue

        spot = where(event["lat"], event["lng"])
        if spot is None:
            skipped["too far from our T stops"] += 1
            continue

        price_min, price_max, is_free = _prices(event)

        rows.append(
            {
                "title": event["title"].strip(),
                "niche": niche,
                "kind": kind,
                "description": _clean(event.get("description")),
                "image_url": _web_link(event.get("image_url")),
                "venue": _clean(event.get("venue")),
                "address": _clean(event.get("address")),
                "lat": event["lat"],
                "lng": event["lng"],
                "start_at": when.isoformat(),
                "ends_at": ends.isoformat() if ends else None,
                "price_min": price_min,
                "price_max": price_max,
                "is_free": is_free,
                "adults_only": bool(event.get("adults_only")),
                # The source's own pick (a college's "featured" event), for
                # Home's spotlight.
                "featured": bool(event.get("featured")),
                # The source's own news ("cancelled", "postponed"). Changed
                # times and venues are worked out later, in changes.py.
                "change_type": event.get("status"),
                "change_new_start": None,
                "change_new_venue": None,
                "source": event["source"],
                "source_id": event["source_id"],
                "source_url": _web_link(event.get("source_url")),
                **spot,
            }
        )
    return rows
