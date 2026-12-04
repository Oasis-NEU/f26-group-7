from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

import pytest

from pipeline import finish
from sources import bpl

PAGE = (Path(__file__).parent / "fixtures" / "bpl_page.xml").read_bytes()
START = datetime(2026, 12, 4, 17, tzinfo=timezone.utc)
END = datetime(2027, 1, 3, 17, tzinfo=timezone.utc)


class FakeResponse:
    def __init__(self, content=PAGE, status_code=200, reason="OK"):
        self.content = content
        self.status_code = status_code
        self.reason = reason
        self.ok = status_code < 400


def fetch():
    calls = []

    def get(url, params, headers, timeout):
        calls.append(params)
        return FakeResponse()

    return bpl.fetch(START, END, get=get, pause=lambda s: None), calls


def test_reads_each_nearby_branch():
    candidates, calls = fetch()
    assert [c["locations"] for c in calls] == [branch for branch, _ in bpl.BRANCHES]
    assert len(candidates) == 3 * len(bpl.BRANCHES)


def test_an_author_talk():
    [talk] = [c for c in fetch()[0] if c["title"] == "Author Talk: Paul Lewis"][:1]
    assert talk["start_at"] == "2026-12-05T19:00:00+00:00"
    assert talk["venue"] == "Boston Public Library, Central Library in Copley Square"
    assert talk["address"] == "700 Boylston Street, Boston, 02116"
    assert (talk["lat"], talk["lng"]) == (42.3494163, -71.0788285)
    assert talk["image_url"] == "https://bpl.bibliocommons.com/events/uploads/raven.jpg"
    assert talk["source_url"] == "https://bpl.bibliocommons.com/events/abc123"  # their terms: link back
    assert talk["source_id"] == "abc123"
    assert talk["featured"] is False  # the library's tag is on most programs
    assert (talk["price_min"], talk["price_max"]) == (0, 0)
    assert talk["skip"] is None


def test_kids_only_events_are_skipped():
    [lego] = [c for c in fetch()[0] if c["title"].startswith("LEGO")][:1]
    assert lego["skip"] == "for kids or teens"


def test_a_long_exhibition_is_kept_once_as_on_view():
    [show] = [c for c in fetch()[0] if c["title"] == "50 Years of First Night"][:1]
    assert show["kind"] == "exhibition"


def test_through_the_pipeline():
    candidates, _ = fetch()
    skipped = Counter()
    rows = finish(candidates, START, END, skipped)
    assert {row["title"] for row in rows} == {"Author Talk: Paul Lewis", "50 Years of First Night"}
    assert skipped["for kids or teens"] >= 1


def test_errors_say_so():
    with pytest.raises(RuntimeError, match="library's feed answered 500"):
        bpl.fetch(START, END, get=lambda *a, **k: FakeResponse(status_code=500, reason="Error"), pause=lambda s: None)
