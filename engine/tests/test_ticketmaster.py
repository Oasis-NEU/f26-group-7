import json
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

import pytest
import requests

import settings
from pipeline import finish
from sources import ticketmaster

PAGE = json.loads((Path(__file__).parent / "fixtures" / "ticketmaster_page.json").read_text())
EVENTS = {event["id"]: event for event in PAGE["_embedded"]["events"]}

START = datetime(2026, 11, 23, tzinfo=timezone.utc)
END = datetime(2026, 12, 23, tzinfo=timezone.utc)


def candidate(event_id):
    return ticketmaster.to_candidate(EVENTS[event_id])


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
        self.calls.append(params)
        return FakeResponse(self.pages[params["page"]])


@pytest.fixture(autouse=True)
def key(monkeypatch):
    monkeypatch.setattr(settings, "TICKETMASTER_API_KEY", "secret-test-key")


def page(number, total_pages):
    return {"_embedded": {"events": [EVENTS["tm-concert"]]}, "page": {"totalPages": total_pages, "number": number}}


# ── Turning one event into a candidate ─────────────────────────────────


def test_a_concert():
    c = candidate("tm-concert")
    assert c["title"] == "The Example Band"
    assert c["source"] == "ticketmaster" and c["source_id"] == "tm-concert"
    assert c["source_url"] == "https://www.ticketmaster.com/event/tm-concert"
    assert c["start_at"] == "2026-11-26T01:00:00Z"
    assert c["venue"] == "Example Hall"
    assert c["address"] == "Lansdowne St, Boston, MA 02215"
    assert (c["lat"], c["lng"]) == (42.347, -71.096)
    assert c["niche"] == "Live music"
    assert (c["price_min"], c["price_max"]) == (35.0, 89.0)
    assert c["adults_only"] is True
    assert c["status"] is None and c["skip"] is None


def test_picks_the_widest_real_4_by_3_picture():
    assert candidate("tm-concert")["image_url"] == "https://img.example/big43.jpg"
    assert candidate("tm-comedy")["image_url"] is None


def test_judges_by_name_and_categories_not_the_fine_print():
    # The notes say "Visa presale" and "Children under 2", which would trip
    # the skip-words "visa" and "children".
    assert candidate("tm-concert")["texts"] == ["The Example Band", "Music", "Rock", "Pop"]
    rows = finish([candidate("tm-concert")], START, END, Counter())
    assert len(rows) == 1


def test_a_cancelled_comedy_show():
    c = candidate("tm-comedy")
    assert c["status"] == "cancelled"
    assert c["niche"] == "Stage"
    assert c["price_min"] is None and c["price_max"] is None


def test_sports_are_skipped():
    assert candidate("tm-game")["skip"] == "sports"


def test_no_location():
    c = candidate("tm-no-location")
    assert c["lat"] is None and c["lng"] is None
    # "Undefined" categories are left out; "rescheduled" is a time change,
    # which change detection works out by itself.
    assert c["texts"] == ["Mystery Venue Jazz", "Music", "Jazz", None]
    assert c["status"] is None


def test_unannounced_times_are_skipped():
    c = candidate("tm-tba")
    assert c["start_at"] is None
    assert c["skip"] == "date or time not announced"


def test_parking_passes_are_skipped():
    assert candidate("tm-parking")["skip"] == "parking pass or add-on"


def test_the_whole_page_through_the_pipeline():
    skipped = Counter()
    rows = finish([ticketmaster.to_candidate(e) for e in EVENTS.values()], START, END, skipped)
    assert [row["source_id"] for row in rows] == ["tm-concert", "tm-comedy"]
    assert rows[0]["stop"] == "Kenmore"
    assert rows[1]["change_type"] == "cancelled"
    assert skipped == Counter(
        {
            "sports": 1,
            "no location": 1,
            "date or time not announced": 1,
            "parking pass or add-on": 1,
        }
    )


# ── Fetching ────────────────────────────────────────────────────────────


def test_asks_for_the_right_area_and_dates():
    get = FakeGet([PAGE])
    ticketmaster.fetch(START, END, get=get, pause=lambda s: None)
    params = get.calls[0]
    assert params["apikey"] == "secret-test-key"
    assert params["latlong"] == ticketmaster.CENTER
    assert params["startDateTime"] == "2026-11-23T00:00:00Z"
    assert params["endDateTime"] == "2026-12-23T00:00:00Z"


def test_reads_every_page():
    get = FakeGet([page(0, 3), page(1, 3), page(2, 3)])
    candidates = ticketmaster.fetch(START, END, get=get, pause=lambda s: None)
    assert [call["page"] for call in get.calls] == [0, 1, 2]
    assert len(candidates) == 3


def test_stops_at_ticketmasters_1000_result_limit():
    get = FakeGet([page(n, 50) for n in range(50)])
    ticketmaster.fetch(START, END, get=get, pause=lambda s: None)
    assert len(get.calls) == 10


def test_needs_a_key(monkeypatch):
    monkeypatch.setattr(settings, "TICKETMASTER_API_KEY", None)
    with pytest.raises(RuntimeError, match="TICKETMASTER_API_KEY is missing"):
        ticketmaster.fetch(START, END, get=FakeGet([PAGE]))


def test_errors_never_show_the_key():
    def refused(url, params, timeout):
        return FakeResponse(status_code=401, reason="Unauthorized")

    def offline(url, params, timeout):
        raise requests.ConnectionError(f"Max retries exceeded with url: {url}?apikey={params['apikey']}")

    for get in (refused, offline):
        with pytest.raises(RuntimeError) as error:
            ticketmaster.fetch(START, END, get=get)
        assert "secret-test-key" not in str(error.value)
