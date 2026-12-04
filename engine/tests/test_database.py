from datetime import datetime, timedelta, timezone

import pytest

import database
import settings
from fake_supabase import FakeClient


def row(source_id, source="ticketmaster", **extra):
    return {"source": source, "source_id": source_id, "title": f"Event {source_id}", **extra}


def test_saves_with_an_upsert_on_source_and_id():
    client = FakeClient()
    database.save(client, [row("1"), row("2")])
    [(_, rows, on_conflict)] = client.upserts()
    assert on_conflict == "source,source_id"
    assert len(rows) == 2


def test_saves_in_batches_of_100():
    client = FakeClient()
    database.save(client, [row(str(n)) for n in range(250)])
    assert [len(rows) for _, rows, _ in client.upserts()] == [100, 100, 50]


def test_saving_again_updates_instead_of_adding():
    client = FakeClient([row("1", going=12)])
    database.save(client, [row("1", title="New title")])
    assert len(client.rows) == 1
    saved = client.rows[("ticketmaster", "1")]
    assert saved["title"] == "New title"
    # The rows never carry going, so it's left as it was.
    assert saved["going"] == 12


def test_loads_only_this_sources_saved_rows():
    client = FakeClient([row("1"), row("2"), row("1", source="eventbrite")])
    stored = database.load_stored(client, "ticketmaster", ["1", "3"])
    assert list(stored) == ["1"]
    assert stored["1"]["source"] == "ticketmaster"


def test_loads_in_batches():
    client = FakeClient()
    database.load_stored(client, "ticketmaster", [str(n) for n in range(150)])
    assert len(client.requests) == 2


def test_connect_names_the_missing_keys(monkeypatch):
    monkeypatch.setattr(settings, "SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setattr(settings, "SUPABASE_SECRET_KEY", None)
    with pytest.raises(RuntimeError, match="SUPABASE_SECRET_KEY missing from engine/.env"):
        database.connect()


def test_records_each_sources_report():
    from collections import Counter
    from datetime import datetime, timezone

    from run import Report

    started = datetime(2026, 11, 23, 12, tzinfo=timezone.utc)
    reports = [
        Report("alpha", fetched=3, new=2, updated=1, changes=["Cancelled: x"], skipped=Counter({"past": 2})),
        Report("beta", error="API down"),
    ]
    client = FakeClient()
    database.record_runs(client, reports, started, dry_run=True)
    alpha, beta = client.inserted["engine_runs"]
    assert alpha == {
        "source": "alpha",
        "started_at": "2026-11-23T12:00:00+00:00",
        "dry_run": True,
        "fetched": 3,
        "kept": 3,
        "added": 2,
        "updated": 1,
        "changes": ["Cancelled: x"],
        "skipped": {"past": 2},
        "error": None,
        "not_set_up": None,
    }
    assert beta["error"] == "API down" and beta["kept"] == 0


def test_records_nothing_when_nothing_ran():
    client = FakeClient()
    database.record_runs(client, [], None, dry_run=False)
    assert client.requests == []


# ── Checking the database and clearing out old events ──────────────────


def test_a_missing_column_names_the_migration_to_run():
    class Missing(Exception):
        message = "column events.featured does not exist"

    class Client:
        def table(self, name):
            raise Missing()

    with pytest.raises(RuntimeError, match="Run the newest migration"):
        database.check_columns(Client())


def test_other_errors_pass_through_unchanged():
    class Client:
        def table(self, name):
            raise ConnectionError("no network")

    with pytest.raises(ConnectionError):
        database.check_columns(Client())


def test_the_column_check_passes_on_a_matching_database():
    database.check_columns(FakeClient())


NOW = datetime(2026, 12, 4, 12, tzinfo=timezone.utc)


def over(source, source_id, days_ago, ends=True):
    start = NOW - timedelta(days=days_ago)
    return {
        "source": source,
        "source_id": source_id,
        "start_at": start.isoformat(),
        "ends_at": (start + timedelta(hours=2)).isoformat() if ends else None,
    }


def test_deletes_only_the_engines_long_over_events():
    client = FakeClient(
        [
            over("bu", "old", 100),
            over("bu", "old-no-end", 100, ends=False),
            over("bu", "recent", 10),
            over("bu", "coming", -3),
            over("user", "old-post", 100),  # someone posted it: kept
            over("ticketmaster", "last-night", 1),  # over: Ticketmaster's terms
            over("ticketmaster", "tomorrow", -1),
        ]
    )
    assert database.delete_past(client, ["bu", "ticketmaster"], NOW) == 3
    assert set(client.rows) == {
        ("bu", "recent"),
        ("bu", "coming"),
        ("user", "old-post"),
        ("ticketmaster", "tomorrow"),
    }
