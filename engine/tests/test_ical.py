from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

import pytest
import requests

from pipeline import finish
from sources import SOURCES, ical

FIXTURE = (Path(__file__).parent / "fixtures" / "sample.ics").read_bytes()
START = datetime(2026, 12, 4, 17, tzinfo=timezone.utc)
END = datetime(2027, 1, 3, 17, tzinfo=timezone.utc)
HOME = (42.3444895, -71.0970163)
FEED = ical.Feed("example", "https://example.org/events/?ical=1", home=HOME)


class FakeResponse:
    def __init__(self, content=FIXTURE, status_code=200, reason="OK"):
        self.content = content
        self.status_code = status_code
        self.reason = reason
        self.ok = status_code < 400


def fetch(geocode=lambda address: (42.3499, -71.0627)):
    return FEED.fetch(START, END, get=lambda url, headers, timeout: FakeResponse(), geocode=geocode)


def by_title(candidates, title):
    return [c for c in candidates if c["title"] == title]


def test_a_show_with_an_address():
    [show] = by_title(fetch(), "The Nutcracker")
    assert show["start_at"] == "2026-12-05T19:00:00-05:00"
    assert show["ends_at"] == "2026-12-05T21:00:00-05:00"
    assert show["venue"] == "Citizens Opera House"
    assert show["address"] == "539 Washington Street, Boston, MA, 02111, United States"
    assert (show["lat"], show["lng"]) == (42.3499, -71.0627)  # looked up
    assert show["image_url"] == "https://example.org/nutcracker.jpg"
    assert show["source_url"] == "https://example.org/event/nutcracker"
    assert show["description"] == "Boston Ballet's & holiday classic."
    assert show["texts"][:3] == ["The Nutcracker", "Dance", "Holiday"]
    assert show["source"] == "example" and show["source_id"] == "show-1@example.org"


def test_map_coordinates_in_the_feed_win():
    looked_up = []
    [jazz] = by_title(fetch(geocode=lambda address: looked_up.append(address)), "Jazz in the courtyard")
    assert (jazz["lat"], jazz["lng"]) == (42.3418, -71.088)
    assert not any("Courtyard" in (a or "") for a in looked_up)
    # No time zone in the feed: Boston's.
    assert jazz["start_at"] == "2026-12-06T20:00:00-05:00"


def test_the_organizations_own_rooms_are_at_home():
    [cocoa] = by_title(fetch(), "Hot cocoa and garland making")
    assert (cocoa["lat"], cocoa["lng"]) == HOME


def test_an_address_that_cant_be_found_falls_back_to_home():
    [show] = by_title(fetch(geocode=lambda address: None), "The Nutcracker")
    assert (show["lat"], show["lng"]) == HOME


def test_all_day_and_members_only_are_skipped():
    candidates = fetch()
    [allday] = by_title(candidates, "Gallery open hours")
    [members] = by_title(candidates, "Members-only mixer")
    assert allday["skip"] == "all-day listing (exhibitions, opening hours)"
    assert members["skip"] == "only for members"


def test_each_date_of_a_repeating_event_has_its_own_id():
    yoga = by_title(fetch(), "Weekly yoga")
    assert [y["source_id"] for y in yoga] == [
        "weekly-1@example.org@2026-12-05",
        "weekly-1@example.org@2026-12-12",
        "weekly-1@example.org@2026-12-19",
    ]


def test_cancelled():
    [off] = by_title(fetch(), "CANCELED: Poetry night")
    assert off["status"] == "cancelled"


def test_the_whole_feed_through_the_pipeline():
    skipped = Counter()
    rows = finish(fetch(), START, END, skipped)
    titles = [row["title"] for row in rows]
    assert "The Nutcracker" in titles and "Jazz in the courtyard" in titles
    assert {row["niche"] for row in rows if row["title"] == "The Nutcracker"} == {"Stage"}
    assert skipped["only for members"] == 1


def test_errors_name_the_feed():
    with pytest.raises(RuntimeError, match="example.org answered 404"):
        FEED.fetch(START, END, get=lambda url, headers, timeout: FakeResponse(status_code=404, reason="Not Found"))

    def offline(url, headers, timeout):
        raise requests.ConnectionError("no network")

    with pytest.raises(RuntimeError, match="couldn't reach example.org"):
        FEED.fetch(START, END, get=offline)
    with pytest.raises(RuntimeError, match="didn't send a calendar"):
        FEED.fetch(START, END, get=lambda url, headers, timeout: FakeResponse(content=b"<html>nope</html>"))


def test_each_feed_is_its_own_source():
    names = [source.NAME for source in SOURCES]
    assert {feed.NAME for feed in ical.FEEDS} <= set(names)
    assert len(set(names)) == len(names)


def test_trumba_style_fields():
    [jazz] = by_title(fetch(), "Jazz ensemble")
    assert jazz["venue"] == "Jordan Hall"  # the livestream link is dropped
    assert jazz["image_url"] == "https://example.org/jazz.jpg"
    assert jazz["source_url"] == "https://example.trumba.com/jazz"
    assert (jazz["lat"], jazz["lng"]) == (42.3410873, -71.0862053)  # a known venue
