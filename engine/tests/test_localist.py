import json
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
import requests

from pipeline import finish
from sources import SOURCES, localist

PAGE = json.loads((Path(__file__).parent / "fixtures" / "localist_page.json").read_text())
CALENDAR = localist.Calendar("example", "calendar.example.edu")

START = datetime(2026, 12, 2, 17, 0, tzinfo=timezone.utc)
END = START + timedelta(days=30)


class FakeResponse:
    def __init__(self, data=None, status_code=200, reason="OK"):
        self._data = data
        self.status_code = status_code
        self.reason = reason
        self.ok = status_code < 400

    def json(self):
        return self._data


class FakeGet:
    """Stands in for requests.get: hands back pages and records each call."""

    def __init__(self, pages):
        self.pages = pages
        self.calls = []

    def __call__(self, url, params, timeout):
        self.calls.append((url, params))
        return FakeResponse(self.pages[params["page"] - 1])


def fetch(pages=(PAGE,)):
    return CALENDAR.fetch(START, END, get=FakeGet(list(pages)), pause=lambda s: None)


def by_title(candidates, title):
    return [c for c in candidates if c["title"] == title]


# ── One listing ─────────────────────────────────────────────────────────


def test_a_concert():
    [c] = by_title(fetch(), "University Orchestra")
    assert c["source"] == "example"
    assert c["source_id"] == "1001"
    assert c["source_url"] == "https://calendar.example.edu/event/101"
    assert c["start_at"] == "2026-12-04T20:00:00-05:00"
    assert c["ends_at"] == "2026-12-04T22:00:00-05:00"
    assert c["venue"] == "Example Concert Hall"
    assert c["address"] == "Huntington Ave, Boston, MA 02115"
    assert (c["lat"], c["lng"]) == (42.3418, -71.088)
    assert (c["price_min"], c["price_max"]) == (0, 0)
    assert c["texts"] == ["University Orchestra", "Music", "Example Concert Hall"]
    assert c["description"] == "About University Orchestra."
    assert c["status"] is None and c["skip"] is None


def test_skips_online_only_events():
    [c] = by_title(fetch(), "Workshop: Python for Poets")
    assert c["skip"] == "online only"


def test_skips_all_day_listings_that_arent_shows():
    copies = by_title(fetch(), "24 Hour Access")
    assert len(copies) == 2
    assert {c["skip"] for c in copies} == {"all-day listing (exhibitions, opening hours)"}


def test_an_all_day_show_is_one_exhibition_for_its_whole_run():
    [c] = by_title(fetch(), "Prints on View")
    assert c["kind"] == "exhibition"
    assert c["niche"] == "Galleries"
    assert c["source_id"] == "event-103"
    assert c["skip"] is None
    # Midnight in Boston on its first day, to midnight after its last.
    assert c["start_at"] == "2026-11-20T00:00:00-05:00"
    assert c["ends_at"] == "2026-12-21T00:00:00-05:00"


def test_a_show_listed_daily_at_noon_is_one_exhibition():
    [c] = by_title(fetch(), "Paintings of the Harbor")
    assert c["kind"] == "exhibition"
    assert c["ends_at"] == "2027-03-01T00:00:00-05:00"


def test_a_show_stays_an_exhibition_on_its_last_listed_day():
    last_day = [e["event"] for e in PAGE["events"] if e["event"]["id"] == 107][0]
    assert localist.is_exhibition(last_day)


def test_a_one_day_gallery_event_is_not_an_exhibition():
    show = [e["event"] for e in PAGE["events"] if e["event"]["id"] == 107][0]
    talk = {**show, "title": "Gallery talk", "first_date": "2026-12-03", "last_date": "2026-12-03"}
    assert not localist.is_exhibition(talk)


def test_skips_events_listed_most_days():
    copies = by_title(fetch(), "Morning Sketch Club")
    assert len(copies) == 5
    assert {c["skip"] for c in copies} == {"repeats most days"}


def test_an_event_listed_a_few_times_is_kept():
    entry = PAGE["events"][0]["event"]
    assert localist.to_candidate("example", entry, listings=4)["skip"] is None


def test_reads_dollar_amounts_from_the_price_text():
    [c] = by_title(fetch(), "Student Theater: A New Play")
    assert (c["price_min"], c["price_max"]) == (5, 10)


def test_price_is_unknown_without_amounts():
    entry = {**PAGE["events"][0]["event"], "free": False, "ticket_cost": "Tickets at the door"}
    c = localist.to_candidate("example", entry)
    assert (c["price_min"], c["price_max"]) == (None, None)


def test_cancelled_in_the_title():
    [c] = by_title(fetch(), "CANCELED: Poetry Reading")
    assert c["status"] == "cancelled"


def test_cancelled_or_postponed_in_the_status():
    entry = PAGE["events"][0]["event"]
    assert localist.to_candidate("example", {**entry, "status": "cancelled"})["status"] == "cancelled"
    assert localist.to_candidate("example", {**entry, "status": "postponed"})["status"] == "postponed"


def test_the_whole_page_through_the_pipeline():
    skipped = Counter()
    rows = finish(fetch(), START, END, skipped)
    assert [row["title"] for row in rows] == [
        "University Orchestra",
        "Prints on View",
        "Student Theater: A New Play",
        "CANCELED: Poetry Reading",
        "Paintings of the Harbor",
    ]
    assert [row["niche"] for row in rows] == ["Live music", "Galleries", "Stage", "Books", "Galleries"]
    assert [row["kind"] for row in rows] == ["event", "exhibition", "event", "event", "exhibition"]
    assert rows[0]["stop"] == "Northeastern University"
    assert rows[3]["change_type"] == "cancelled"
    # Opened before the dates searched, but still on view during them.
    assert rows[1]["start_at"] < START.isoformat()
    assert skipped == Counter(
        {"online only": 1, "all-day listing (exhibitions, opening hours)": 2, "repeats most days": 5}
    )


# ── Fetching ────────────────────────────────────────────────────────────


def test_asks_for_the_dates_in_boston():
    get = FakeGet([PAGE])
    CALENDAR.fetch(START, END, get=get, pause=lambda s: None)
    url, params = get.calls[0]
    assert url == "https://calendar.example.edu/api/2/events"
    # 5 PM UTC on Dec 2 is noon in Boston: the search starts that day.
    assert params == {"start": "2026-12-02", "days": 31, "pp": 100, "page": 1}


def test_reads_every_page():
    first = {"events": PAGE["events"][:4], "page": {"current": 1, "total": 2}}
    second = {"events": PAGE["events"][4:], "page": {"current": 2, "total": 2}}
    get = FakeGet([first, second])
    candidates = CALENDAR.fetch(START, END, get=get, pause=lambda s: None)
    assert [params["page"] for _, params in get.calls] == [1, 2]
    # 15 listings; the two shows' extra days fold into one each.
    assert len(candidates) == 13


def test_counts_repeats_across_pages():
    # The 5 sketch club listings (the 5th to 9th) are split across two pages.
    first = {"events": PAGE["events"][:6], "page": {"current": 1, "total": 2}}
    second = {"events": PAGE["events"][6:], "page": {"current": 2, "total": 2}}
    candidates = CALENDAR.fetch(START, END, get=FakeGet([first, second]), pause=lambda s: None)
    assert {c["skip"] for c in by_title(candidates, "Morning Sketch Club")} == {"repeats most days"}


def test_errors_name_the_calendar():
    def down(url, params, timeout):
        return FakeResponse(status_code=503, reason="Service Unavailable")

    def offline(url, params, timeout):
        raise requests.ConnectionError("no network")

    with pytest.raises(RuntimeError, match="calendar.example.edu answered 503"):
        CALENDAR.fetch(START, END, get=down, pause=lambda s: None)
    with pytest.raises(RuntimeError, match="couldn't reach calendar.example.edu"):
        CALENDAR.fetch(START, END, get=offline, pause=lambda s: None)


def test_a_timeout_is_tried_again():
    calls = []
    waits = []

    def flaky(url, params, timeout):
        calls.append(url)
        if len(calls) == 1:
            raise requests.ReadTimeout("slow")
        return FakeResponse({"events": [], "page": {"current": 1, "total": 1}})

    assert CALENDAR.fetch(START, END, get=flaky, pause=waits.append) == []
    assert len(calls) == 2
    assert waits == [5]


def test_gives_up_after_three_tries_and_never_retries_a_refusal():
    calls = []

    def down(url, params, timeout):
        calls.append(url)
        return FakeResponse(status_code=503, reason="Service Unavailable")

    with pytest.raises(RuntimeError):
        CALENDAR.fetch(START, END, get=down, pause=lambda s: None)
    assert len(calls) == 3

    calls.clear()

    def missing(url, params, timeout):
        calls.append(url)
        return FakeResponse(status_code=404, reason="Not Found")

    with pytest.raises(RuntimeError, match="answered 404"):
        CALENDAR.fetch(START, END, get=missing, pause=lambda s: None)
    assert len(calls) == 1


def test_each_college_is_its_own_source():
    names = [source.NAME for source in SOURCES]
    assert names[:4] == ["northeastern", "massart", "suffolk", "emmanuel"]
    assert len(set(names)) == len(names)
