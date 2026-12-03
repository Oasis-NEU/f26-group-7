"""Changed plans: comparing an event as its source has it now with the row
saved last time, to fill the columns behind the site's yellow alerts
(delayed, running early, cancelled, postponed, venue change).

The same for every source: it only reads the standard row from finish().
"""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

# The source's own news. These win over anything worked out here.
OFF = {"cancelled", "postponed"}

# Times closer than this count as the same.
SAME_TIME = timedelta(minutes=1)

BOSTON = ZoneInfo("America/New_York")


def _time(text):
    return datetime.fromisoformat(text) if text else None


def _same_place(a, b):
    """Venue names match, ignoring capitals and extra spaces. An unknown
    venue never counts as a move."""
    if not a or not b:
        return True
    return " ".join(a.split()).casefold() == " ".join(b.split()).casefold()


def apply_changes(row, stored):
    """The row to save, given the event as the source has it now (`row`,
    from finish()) and the row saved last time (`stored`, or None when the
    event is new). Returns None when the event shouldn't be saved.

    The original plan stays put: start_at, venue and address keep what was
    first saved, and the new time or venue goes in change_new_start or
    change_new_venue. That's what the site shows: the old time struck out,
    with "Delayed: now 9 PM" beside it.
    """
    if stored is None:
        # Already off the first time we see it: nobody knew about it, so
        # there's nothing to tell anyone.
        if row["change_type"] in OFF:
            return None
        return row

    # An exhibition's dates just update: there's no "delayed" for a show.
    exhibition = row.get("kind") == "exhibition"
    saved = {
        **row,
        "start_at": row["start_at"] if exhibition else stored["start_at"],
        "venue": stored["venue"],
        "address": stored["address"],
        "change_new_start": None,
        "change_new_venue": None,
    }

    if row["change_type"] in OFF:
        return saved

    now, before = _time(row["start_at"]), _time(stored["start_at"])
    if not exhibition and abs(now - before) >= SAME_TIME:
        saved["change_type"] = "delayed" if now > before else "early"
        saved["change_new_start"] = row["start_at"]
        # The site moves the end by the same amount as the start, so keep
        # the original end, or it would be moved twice.
        saved["ends_at"] = stored.get("ends_at")
    elif not _same_place(row["venue"], stored["venue"]):
        saved["change_type"] = "detour"
        saved["change_new_venue"] = row["venue"]
    else:
        # Back to the original plan, or never changed.
        saved["change_type"] = None
    return saved


def _plan(row):
    return (row.get("change_type"), _time(row.get("change_new_start")), row.get("change_new_venue"))


def _when(text):
    """"Fri, Nov 28, 9:00 PM", in Boston time."""
    return _time(text).astimezone(BOSTON).strftime("%a, %b %-d, %-I:%M %p")


def describe_change(saved, stored):
    """One line for the run report when this run noticed a new change, or
    None when nothing is new (including events seen for the first time)."""
    if stored is None or _plan(saved) == _plan(stored):
        return None

    title = f'"{saved["title"]}"'
    change = saved["change_type"]
    if change is None:
        return f"Back to the original plan: {title}"
    if change == "cancelled":
        return f"Cancelled: {title}"
    if change == "postponed":
        return f"Postponed: {title}"
    if change == "detour":
        return f"Venue change: {title}, now at {saved['change_new_venue']}"
    label = "Delayed" if change == "delayed" else "Running early"
    return f"{label}: {title}, now {_when(saved['change_new_start'])}"
