from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

import database
import run
from fake_supabase import FakeClient

NOW = datetime(2026, 11, 23, 17, 0, tzinfo=timezone.utc)
START, END = NOW, NOW + timedelta(days=30)


def candidate(source, source_id, title, hours=48, **extra):
    """A candidate near Symphony, `hours` from now."""
    return {
        "title": title,
        "texts": [title],
        "start_at": (NOW + timedelta(hours=hours)).isoformat(),
        "venue": "Example Hall",
        "lat": 42.3427,
        "lng": -71.0851,
        "source": source,
        "source_id": source_id,
        **extra,
    }


def source(name, candidates):
    """A pretend source: the same shape as a file in engine/sources/."""
    return SimpleNamespace(NAME=name, fetch=lambda start, end: candidates)


def broken(name, message):
    def fetch(start, end):
        raise RuntimeError(message)

    return SimpleNamespace(NAME=name, fetch=fetch)


ALPHA = source(
    "alpha",
    [
        candidate("alpha", "1", "Jazz night"),
        candidate("alpha", "2", "Vinyl swap"),
        candidate("alpha", "3", "Alumni mixer"),  # a skip-word
    ],
)
BETA = source("beta", [candidate("beta", "1", "Film night")])


def test_saves_each_sources_events():
    client = FakeClient()
    reports = [run.run_source(s, client, START, END, dry_run=False) for s in (ALPHA, BETA)]
    assert [(r.name, r.fetched, r.new, r.updated) for r in reports] == [("alpha", 3, 2, 0), ("beta", 1, 1, 0)]
    assert reports[0].skipped == {'skip-word "alumni"': 1}
    # Two sources can use the same id without clashing.
    assert set(client.rows) == {("alpha", "1"), ("alpha", "2"), ("beta", "1")}


def test_a_dry_run_saves_nothing():
    client = FakeClient()
    report = run.run_source(ALPHA, client, START, END, dry_run=True)
    assert report.new == 2
    assert client.upserts() == []


def test_runs_without_a_database_for_a_dry_run():
    report = run.run_source(ALPHA, None, START, END, dry_run=True)
    assert report.error is None and report.new == 2


def test_the_second_run_updates_and_notices_changes():
    client = FakeClient()
    run.run_source(ALPHA, client, START, END, dry_run=False)

    delayed = source(
        "alpha",
        [
            candidate("alpha", "1", "Jazz night", hours=50),
            candidate("alpha", "2", "Vinyl swap", status="cancelled"),
        ],
    )
    report = run.run_source(delayed, client, START, END, dry_run=False)
    assert (report.new, report.updated) == (0, 2)
    assert report.changes[0].startswith('Delayed: "Jazz night", now')
    assert report.changes[1] == 'Cancelled: "Vinyl swap"'
    assert client.rows[("alpha", "1")]["change_type"] == "delayed"
    assert client.rows[("alpha", "2")]["change_type"] == "cancelled"
    assert len(client.rows) == 2


def test_one_source_failing_doesnt_stop_the_others():
    client = FakeClient()
    reports = [
        run.run_source(s, client, START, END, dry_run=False)
        for s in (broken("alpha", "API down"), BETA)
    ]
    assert reports[0].error == "API down"
    assert reports[1].new == 1 and ("beta", "1") in client.rows


def test_a_source_waiting_for_its_key_is_a_note_not_a_failure(monkeypatch, capsys):
    from sources import NotSetUp

    def fetch(start, end):
        raise NotSetUp("TICKETMASTER_API_KEY isn't in engine/.env yet")

    waiting = SimpleNamespace(NAME="ticketmaster", fetch=fetch)
    monkeypatch.setattr(run, "SOURCES", [ALPHA, waiting])
    monkeypatch.setattr(run, "_now", lambda: NOW)
    monkeypatch.setattr(database, "connect", lambda: FakeClient())
    assert run.main([]) == 0
    out = capsys.readouterr().out
    assert "ticketmaster\n  Not set up yet: TICKETMASTER_API_KEY isn't in engine/.env yet" in out


def test_the_report():
    client = FakeClient()
    reports = [
        run.run_source(ALPHA, client, START, END, dry_run=True),
        run.run_source(broken("beta", "API down"), client, START, END, dry_run=True),
    ]
    text = run.format_report(reports, START, END, dry_run=True)
    assert text.splitlines() == [
        "Espial engine: dry run, nothing saved",
        "Ran Mon, Nov 23, 12:00 PM",
        "Events starting Mon, Nov 23 to Wed, Dec 23",
        "",
        "alpha",
        "  Fetched 3",
        "  Kept 2: 2 new, 0 already saved",
        "  Skipped 1:",
        '    1  skip-word "alumni"',
        "",
        "beta",
        "  Failed: API down",
    ]


# ── Starting it from the command line ──────────────────────────────────


@pytest.fixture
def two_sources(monkeypatch):
    monkeypatch.setattr(run, "SOURCES", [ALPHA, broken("beta", "API down")])
    # Pretend it's NOW, so the sample events are always in the coming month.
    monkeypatch.setattr(run, "_now", lambda: NOW)


def test_main_runs_every_source_and_reports_a_failure(monkeypatch, capsys, two_sources):
    client = FakeClient()
    monkeypatch.setattr(database, "connect", lambda: client)
    assert run.main([]) == 1  # beta failed
    out = capsys.readouterr().out
    assert "alpha\n  Fetched 3" in out and "Failed: API down" in out
    assert ("alpha", "1") in client.rows


def test_main_records_the_run_for_admin(monkeypatch, capsys, two_sources):
    client = FakeClient()
    monkeypatch.setattr(database, "connect", lambda: client)
    run.main(["--dry-run"])
    runs = client.inserted["engine_runs"]
    assert [r["source"] for r in runs] == ["alpha", "beta"]
    assert all(r["dry_run"] for r in runs)
    assert runs[1]["error"] == "API down"


def test_main_still_reports_when_recording_fails(monkeypatch, capsys, two_sources):
    client = FakeClient()
    monkeypatch.setattr(database, "connect", lambda: client)

    def no_table(*args):
        raise RuntimeError("engine_runs doesn't exist")

    monkeypatch.setattr(database, "record_runs", no_table)
    assert run.main(["--source", "alpha"]) == 0
    out = capsys.readouterr().out
    assert "alpha\n  Fetched 3" in out
    assert "Couldn't record this run for /admin: engine_runs doesn't exist" in out


def test_main_can_run_one_source(monkeypatch, capsys, two_sources):
    monkeypatch.setattr(database, "connect", lambda: FakeClient())
    assert run.main(["--source", "alpha"]) == 0
    assert "beta" not in capsys.readouterr().out


def test_main_needs_a_database_to_save(monkeypatch, capsys, two_sources):
    def no_keys():
        raise RuntimeError("SUPABASE_SECRET_KEY missing from engine/.env")

    monkeypatch.setattr(database, "connect", no_keys)
    assert run.main([]) == 1
    assert "Can't save: SUPABASE_SECRET_KEY missing" in capsys.readouterr().out

    assert run.main(["--dry-run", "--source", "alpha"]) == 0
    assert "every event counts as new" in capsys.readouterr().out


# ── Events that vanish from a source that lists everything ─────────────


def listing_everything(name, candidates):
    return SimpleNamespace(NAME=name, fetch=lambda start, end: candidates, LISTS_EVERYTHING=True)


def saved(source_id, hours=24, **extra):
    """A row saved by an earlier run of the "alpha" source."""
    return {
        "source": "alpha",
        "source_id": source_id,
        "title": f"Event {source_id}",
        "start_at": (NOW + timedelta(hours=hours)).isoformat(),
        "kind": "event",
        "change_type": None,
        "change_new_start": None,
        **extra,
    }


ALPHA_EVERYTHING = listing_everything("alpha", ALPHA.fetch(None, None))


def test_a_vanished_event_is_marked_cancelled():
    client = FakeClient([saved("9")])
    report = run.run_source(ALPHA_EVERYTHING, client, START, END, dry_run=False)
    assert client.rows[("alpha", "9")]["change_type"] == "cancelled"
    assert 'Gone from the source (marked cancelled): "Event 9"' in report.changes


def test_an_event_still_listed_but_filtered_out_is_left_alone():
    # "3" is the alumni mixer: still in the listing, dropped by a skip-word.
    client = FakeClient([saved("3")])
    run.run_source(ALPHA_EVERYTHING, client, START, END, dry_run=False)
    assert client.rows[("alpha", "3")]["change_type"] is None


def test_events_that_already_started_or_are_past_the_dates_are_left_alone():
    client = FakeClient([saved("past", hours=-2), saved("later", hours=24 * 40)])
    run.run_source(ALPHA_EVERYTHING, client, START, END, dry_run=False)
    assert client.updates() == []


def test_uses_the_new_time_of_a_delayed_event():
    # Originally 2 hours ago, delayed to tomorrow: still upcoming.
    client = FakeClient([saved("9", hours=-2, change_type="delayed", change_new_start=(NOW + timedelta(hours=24)).isoformat())])
    run.run_source(ALPHA_EVERYTHING, client, START, END, dry_run=False)
    assert client.rows[("alpha", "9")]["change_type"] == "cancelled"


def test_only_sources_that_list_everything():
    client = FakeClient([saved("9")])
    run.run_source(ALPHA, client, START, END, dry_run=False)
    assert client.rows[("alpha", "9")]["change_type"] is None


def test_a_dry_run_reports_vanished_events_without_saving():
    client = FakeClient([saved("9")])
    report = run.run_source(ALPHA_EVERYTHING, client, START, END, dry_run=True)
    assert 'Gone from the source (marked cancelled): "Event 9"' in report.changes
    assert client.rows[("alpha", "9")]["change_type"] is None


def test_a_vanished_event_that_comes_back_is_restored():
    client = FakeClient()
    run.run_source(ALPHA_EVERYTHING, client, START, END, dry_run=False)  # saves 1 and 2

    without_2 = listing_everything("alpha", [c for c in ALPHA.fetch(None, None) if c["source_id"] != "2"])
    run.run_source(without_2, client, START, END, dry_run=False)
    assert client.rows[("alpha", "2")]["change_type"] == "cancelled"

    report = run.run_source(ALPHA_EVERYTHING, client, START, END, dry_run=False)
    assert client.rows[("alpha", "2")]["change_type"] is None
    assert 'Back to the original plan: "Vinyl swap"' in report.changes


def test_a_vanished_exhibition_that_already_opened_is_marked_cancelled():
    show = saved("show-1", hours=-24 * 10, kind="exhibition", ends_at=(NOW + timedelta(days=20)).isoformat())
    closed = saved("show-2", hours=-24 * 30, kind="exhibition", ends_at=(NOW - timedelta(days=2)).isoformat())
    client = FakeClient([show, closed])
    run.run_source(ALPHA_EVERYTHING, client, START, END, dry_run=False)
    assert client.rows[("alpha", "show-1")]["change_type"] == "cancelled"
    # Already closed: not expected in the listing, so left alone.
    assert client.rows[("alpha", "show-2")]["change_type"] is None



# ── A listing that looks broken isn't taken as cancellations ───────────


def test_an_empty_listing_cancels_nothing():
    client = FakeClient([saved("8"), saved("9")])
    report = run.run_source(listing_everything("alpha", []), client, START, END, dry_run=False)
    assert client.updates() == []
    assert report.changes == ["Skipped the cancel check: the source listed nothing, but 2 saved events are coming up"]


def test_many_events_vanishing_at_once_cancels_nothing():
    # 6 of 8 saved events missing: more likely a broken page than 6 cancellations.
    client = FakeClient([saved(str(n)) for n in range(4, 10)])
    run.run_source(ALPHA, client, START, END, dry_run=False)  # saves 1 and 2
    report = run.run_source(ALPHA_EVERYTHING, client, START, END, dry_run=False)
    assert client.updates() == []
    assert report.changes == ["Skipped the cancel check: 6 of 8 saved events vanished at once"]


def test_a_few_vanishing_among_many_are_still_cancelled():
    # 5 gone of 20 upcoming (25%): believable, so they're cancelled.
    listed = [candidate("alpha", str(n), f"Show {n}") for n in range(15)]
    client = FakeClient([saved(str(n)) for n in range(20)])
    run.run_source(listing_everything("alpha", listed), client, START, END, dry_run=False)
    cancelled = {key[1] for key, row in client.rows.items() if row["change_type"] == "cancelled"}
    assert cancelled == {"15", "16", "17", "18", "19"}


# ── Scheduled runs: waiting for the network, trying again, cleaning up ─


def test_waits_for_the_network_after_waking(monkeypatch):
    monkeypatch.setattr(run.settings, "SUPABASE_URL", "https://example.supabase.co")
    answers = iter([run.requests.ConnectionError(), run.requests.ConnectionError(), "ok"])
    pauses = []

    def get(url, timeout):
        answer = next(answers)
        if isinstance(answer, Exception):
            raise answer

    assert run._wait_for_network(get, pauses.append) is True
    assert pauses == [run.WAIT_EVERY, run.WAIT_EVERY]


def test_gives_up_waiting_after_about_3_minutes(monkeypatch):
    monkeypatch.setattr(run.settings, "SUPABASE_URL", "https://example.supabase.co")

    def get(url, timeout):
        raise run.requests.ConnectionError()

    pauses = []
    assert run._wait_for_network(get, pauses.append) is False
    assert sum(pauses) == (run.WAIT_TRIES - 1) * run.WAIT_EVERY == 165


def test_retry_tries_a_failed_source_once_more(monkeypatch, capsys, two_sources):
    client = FakeClient()
    monkeypatch.setattr(database, "connect", lambda: client)
    monkeypatch.setattr(run, "_wait_for_network", lambda: True)
    slept = []
    monkeypatch.setattr(run, "_sleep", slept.append)

    # beta fails the first time, then works.
    tries = iter([RuntimeError("network down"), [candidate("beta", "1", "Film night")]])

    def flaky(start, end):
        result = next(tries)
        if isinstance(result, Exception):
            raise result
        return result

    monkeypatch.setattr(run, "SOURCES", [ALPHA, SimpleNamespace(NAME="beta", fetch=flaky)])
    assert run.main(["--retry"]) == 0
    assert slept == [600]
    out = capsys.readouterr().out
    assert "Tried again 10 minutes later: beta." in out
    assert ("beta", "1") in client.rows
    assert [r["error"] for r in client.inserted["engine_runs"]] == [None, None]


def test_without_retry_a_failure_isnt_tried_again(monkeypatch, capsys, two_sources):
    monkeypatch.setattr(database, "connect", lambda: FakeClient())
    monkeypatch.setattr(run, "_sleep", lambda seconds: pytest.fail("shouldn't wait"))
    assert run.main([]) == 1


def test_a_database_behind_the_engine_stops_the_run(monkeypatch, capsys, two_sources):
    def behind(client):
        raise RuntimeError("The database is behind the engine (column events.featured does not exist).")

    monkeypatch.setattr(database, "connect", lambda: FakeClient())
    monkeypatch.setattr(database, "check_columns", behind)
    assert run.main([]) == 1
    assert "Can't save: The database is behind the engine" in capsys.readouterr().out


def test_a_full_run_deletes_long_over_events(monkeypatch, capsys, two_sources):
    old = saved("old", hours=-24 * 100)
    client = FakeClient([old])
    monkeypatch.setattr(database, "connect", lambda: client)
    monkeypatch.setattr(run, "SOURCES", [ALPHA])
    run.main([])
    assert ("alpha", "old") not in client.rows
    assert "Deleted 1 long-over event." in capsys.readouterr().out


def test_a_dry_run_deletes_nothing(monkeypatch, capsys, two_sources):
    client = FakeClient([saved("old", hours=-24 * 100)])
    monkeypatch.setattr(database, "connect", lambda: client)
    run.main(["--dry-run"])
    assert ("alpha", "old") in client.rows


# ── Sources whose photos we keep copies of ─────────────────────────────


def test_copies_photos_only_for_sources_that_ask_and_only_when_saving(monkeypatch):
    copied = []
    monkeypatch.setattr(run.images, "keep_copies", lambda client, name, rows, stored, skipped: copied.append(name))
    keeper = SimpleNamespace(NAME="alpha", fetch=ALPHA.fetch, KEEP_IMAGE_COPIES=True)
    run.run_source(keeper, FakeClient(), START, END, dry_run=True)
    run.run_source(ALPHA, FakeClient(), START, END, dry_run=False)
    assert copied == []
    run.run_source(keeper, FakeClient(), START, END, dry_run=False)
    assert copied == ["alpha"]
