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
