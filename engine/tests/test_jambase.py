from datetime import datetime, timezone

import pytest

import settings
from sources import NotSetUp, jambase

START = datetime(2026, 12, 4, 17, tzinfo=timezone.utc)
END = datetime(2027, 1, 3, 17, tzinfo=timezone.utc)

SHOW = {
    "identifier": "jambase:16792383",
    "name": "Brett Eldredge at Boch Center Wang Theatre",
    "startDate": "2026-12-04T20:00:00",
    "endDate": "2026-12-04",
    "eventStatus": "scheduled",
    "url": "https://www.jambase.com/show/brett-eldredge",
    "image": "https://www.jambase.com/brett.jpg",
    "isAccessibleForFree": False,
    "offers": [{"url": "https://ticketmaster.evyy.net/c/1?u=tickets"}],
    "location": {
        "name": "Boch Center Wang Theatre",
        "geo": {"latitude": 42.35, "longitude": -71.0652},
        "address": {"streetAddress": "270 Tremont St", "addressLocality": "Boston", "postalCode": "02116"},
    },
}


class FakeResponse:
    def __init__(self, data, status_code=200, reason="OK"):
        self._data = data
        self.status_code = status_code
        self.reason = reason
        self.ok = status_code < 400

    def json(self):
        return self._data


@pytest.fixture(autouse=True)
def usage_file(tmp_path, monkeypatch):
    """Each test counts requests in a file of its own (never the real one)."""
    monkeypatch.setattr(jambase, "USAGE_FILE", tmp_path / "jambase-usage.json")


@pytest.fixture
def key(monkeypatch):
    monkeypatch.setattr(settings, "JAMBASE_API_KEY", "jbd_test")


def test_waits_for_its_key(monkeypatch):
    monkeypatch.setattr(settings, "JAMBASE_API_KEY", None)
    with pytest.raises(NotSetUp, match="JAMBASE_API_KEY"):
        jambase.fetch(START, END)


def test_a_show(key):
    calls = []

    def get(url, params, headers, timeout):
        calls.append((params, headers))
        return FakeResponse({"events": [SHOW], "pagination": {"nextPage": None}})

    [show] = jambase.fetch(START, END, get=get)
    params, headers = calls[0]
    assert headers["Authorization"] == "Bearer jbd_test"
    assert params["geoMetroId"] == jambase.BOSTON_METRO
    assert (params["eventDateFrom"], params["eventDateTo"]) == ("2026-12-04", "2027-01-03")
    assert show["start_at"] == "2026-12-04T20:00:00-05:00"  # Boston time
    assert show["niche"] == "Live music"
    assert (show["lat"], show["lng"]) == (42.35, -71.0652)
    assert show["address"] == "270 Tremont St, Boston, 02116"
    # Their rule: the ticket link exactly as returned.
    assert show["source_url"] == "https://ticketmaster.evyy.net/c/1?u=tickets"
    assert show["source_id"] == "jambase:16792383"


def test_falls_back_to_the_jambase_page_and_reads_the_status():
    candidate = jambase.to_candidate({**SHOW, "offers": [], "eventStatus": "cancelled"})
    assert candidate["source_url"] == "https://www.jambase.com/show/brett-eldredge"
    assert candidate["status"] == "cancelled"
    assert jambase.to_candidate({**SHOW, "startDate": "2026-12-04"})["skip"] == "no start time"


def test_reads_every_page(key):
    pages = iter([
        FakeResponse({"events": [SHOW], "pagination": {"nextPage": 2}}),
        FakeResponse({"events": [{**SHOW, "identifier": "jambase:2"}], "pagination": {"nextPage": None}}),
    ])
    assert len(jambase.fetch(START, END, get=lambda *a, **k: next(pages))) == 2


def test_errors_say_so(key):
    with pytest.raises(RuntimeError, match="JamBase answered 500"):
        jambase.fetch(START, END, get=lambda *a, **k: FakeResponse({}, status_code=500, reason="Server Error"))


def test_a_key_that_stops_working_is_a_note_not_a_failure(key):
    with pytest.raises(NotSetUp, match="trial may have ended"):
        jambase.fetch(START, END, get=lambda *a, **k: FakeResponse({}, status_code=401, reason="Unauthorized"))


def test_counts_each_request(key):
    def get(*args, **kwargs):
        return FakeResponse({"events": [SHOW], "pagination": {"nextPage": None}})

    december = datetime(2026, 12, 4, tzinfo=timezone.utc)
    jambase.fetch(START, END, get=get, today=december)
    jambase.fetch(START, END, get=get, today=december)
    assert jambase._usage("2026-12") == 2
    # A new month starts from zero.
    assert jambase._usage("2027-01") == 0


def test_stops_before_it_could_cost_money(key, monkeypatch):
    monkeypatch.setattr(jambase, "MONTHLY_BUDGET", 2)
    calls = []

    def get(*args, **kwargs):
        calls.append(1)
        return FakeResponse({"events": [SHOW], "pagination": {"nextPage": None}})

    december = datetime(2026, 12, 4, tzinfo=timezone.utc)
    jambase.fetch(START, END, get=get, today=december)
    jambase.fetch(START, END, get=get, today=december)
    with pytest.raises(NotSetUp, match="paused until the 1st"):
        jambase.fetch(START, END, get=get, today=december)
    assert len(calls) == 2
    # Next month it runs again.
    assert len(jambase.fetch(START, END, get=get, today=datetime(2027, 1, 1, tzinfo=timezone.utc))) == 1
