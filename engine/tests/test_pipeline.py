from collections import Counter
from datetime import datetime, timezone

from pipeline import finish

START = datetime(2026, 10, 12, tzinfo=timezone.utc)
END = datetime(2026, 10, 26, tzinfo=timezone.utc)

# The columns every row has, so rows can be saved together.
COLUMNS = {
    "title", "niche", "kind", "description", "image_url", "venue", "address", "lat",
    "lng", "start_at", "ends_at", "price_min", "price_max", "is_free",
    "adults_only", "featured", "change_type", "change_new_start", "change_new_venue",
    "source", "source_id", "source_url", "stop", "line", "neighborhood",
    "walk_minutes",
}


def candidate(**changes):
    """A good candidate near Symphony; change fields to test each check."""
    event = {
        "title": "Jazz night",
        "texts": ["Jazz night"],
        "venue": "A basement",
        "lat": 42.3427,
        "lng": -71.0851,
        "start_at": "2026-10-14T20:00:00-04:00",
        "source": "test",
        "source_id": "1",
        "source_url": "https://example.com/1",
    }
    return {**event, **changes}


def finish_one(**changes):
    rows = finish([candidate(**changes)], START, END, Counter())
    assert len(rows) == 1
    return rows[0]


def test_keeps_a_good_event():
    skipped = Counter()
    rows = finish([candidate()], START, END, skipped)
    assert len(rows) == 1
    row = rows[0]
    assert row["niche"] == "Live music"
    assert row["stop"] == "Symphony"
    assert row["adults_only"] is False
    assert row["lat"] == 42.3427
    assert not skipped


def test_every_row_has_the_same_columns():
    assert set(finish_one()) == COLUMNS
    assert set(finish_one(description="Hi", price_min=5, status="cancelled")) == COLUMNS


def test_never_sends_the_sites_own_columns():
    row = finish_one()
    assert "going" not in row and "status" not in row and "submitted_by" not in row
    assert "texts" not in row


def test_counts_why_events_were_skipped():
    skipped = Counter()
    candidates = [
        candidate(source_id="a", start_at="2026-12-01T20:00:00-05:00"),
        candidate(source_id="b", texts=["Alumni jazz night"]),
        candidate(source_id="c", texts=["Untitled"]),
        candidate(source_id="d", lat=None, lng=None),
        candidate(source_id="e", lat=42.2626, lng=-71.8023),  # Worcester
    ]
    assert finish(candidates, START, END, skipped) == []
    assert skipped == Counter(
        {
            "outside the dates searched": 1,
            'skip-word "alumni"': 1,
            "doesn't fit a niche": 1,
            "no location": 1,
            "too far from our T stops": 1,
        }
    )


def test_keeps_one_row_per_event():
    skipped = Counter()
    rows = finish([candidate(), candidate(title="Jazz night again")], START, END, skipped)
    assert [row["title"] for row in rows] == ["Jazz night"]
    assert skipped == Counter({"listed twice": 1})


def test_a_source_can_rule_an_event_out():
    skipped = Counter()
    rows = finish([candidate(skip="sports", start_at=None)], START, END, skipped)
    assert rows == []
    assert skipped == Counter({"sports": 1})


def test_a_source_can_set_the_niche():
    rows = finish([candidate(texts=["Untitled"], niche="Stage")], START, END, Counter())
    assert rows[0]["niche"] == "Stage"


def test_prices():
    free = finish_one(price_min=0, price_max=0)
    assert (free["price_min"], free["price_max"], free["is_free"]) == (0, 0, True)

    range_ = finish_one(price_min=15, price_max=40)
    assert (range_["price_min"], range_["price_max"], range_["is_free"]) == (15, 40, False)

    from_only = finish_one(price_min=20)
    assert (from_only["price_min"], from_only["price_max"]) == (20, 20)

    unknown = finish_one()
    assert (unknown["price_min"], unknown["price_max"], unknown["is_free"]) == (None, None, None)


def test_skips_a_start_time_without_a_time_zone_instead_of_failing():
    skipped = Counter()
    candidates = [
        candidate(source_id="a", start_at="2026-10-14T20:00:00"),
        candidate(source_id="b"),
    ]
    rows = finish(candidates, START, END, skipped)
    assert [row["source_id"] for row in rows] == ["b"]
    assert skipped == Counter({"start time has no time zone": 1})


def test_drops_an_end_time_without_a_time_zone():
    assert finish_one(ends_at="2026-10-14T22:00:00")["ends_at"] is None


def test_drops_an_end_time_that_isnt_after_the_start():
    assert finish_one(ends_at="2026-10-14T22:00:00-04:00")["ends_at"] == "2026-10-14T22:00:00-04:00"
    assert finish_one(ends_at="2026-10-14T19:00:00-04:00")["ends_at"] is None


def test_passes_the_sources_status_on_as_the_change():
    assert finish_one()["change_type"] is None
    assert finish_one(status="cancelled")["change_type"] == "cancelled"


def test_trims_text_and_turns_blanks_into_none():
    row = finish_one(title="  Jazz night ", description="   ", address=" Boylston St ")
    assert row["title"] == "Jazz night"
    assert row["description"] is None
    assert row["address"] == "Boylston St"


def test_marks_adults_only():
    assert finish_one(adults_only=True)["adults_only"] is True


def test_keeps_only_ordinary_web_links():
    row = finish_one(source_url="javascript:alert(1)", image_url="data:image/png;base64,AAAA")
    assert row["source_url"] is None and row["image_url"] is None
    row = finish_one(source_url=" https://example.com/1 ", image_url="http://example.com/a.jpg")
    assert row["source_url"] == "https://example.com/1"
    assert row["image_url"] == "http://example.com/a.jpg"


def test_the_database_check_looks_for_every_column_the_engine_saves():
    import database

    assert set(database.SAVED_COLUMNS.split(",")) == COLUMNS
