from changes import apply_changes, describe_change

ORIGINAL = "2026-11-28T00:00:00+00:00"  # Fri Nov 27, 7 PM in Boston


def row(**changes):
    """An event as the source has it now (from finish())."""
    base = {
        "title": "Jazz night",
        "venue": "Example Hall",
        "address": "Lansdowne St, Boston, MA 02215",
        "start_at": ORIGINAL,
        "ends_at": "2026-11-28T02:00:00+00:00",
        "change_type": None,
        "change_new_start": None,
        "change_new_venue": None,
        "source_id": "1",
    }
    return {**base, **changes}


def stored(**changes):
    """The row saved last time."""
    return row(**changes)


# ── New events ──────────────────────────────────────────────────────────


def test_a_new_event_is_saved_as_is():
    assert apply_changes(row(), None) == row()


def test_a_new_event_that_is_already_off_is_not_saved():
    assert apply_changes(row(change_type="cancelled"), None) is None
    assert apply_changes(row(change_type="postponed"), None) is None


# ── Changes ─────────────────────────────────────────────────────────────


def test_nothing_changed():
    assert apply_changes(row(), stored())["change_type"] is None


def test_delayed():
    saved = apply_changes(row(start_at="2026-11-28T01:30:00+00:00"), stored())
    assert saved["change_type"] == "delayed"
    assert saved["change_new_start"] == "2026-11-28T01:30:00+00:00"
    assert saved["start_at"] == ORIGINAL  # the original plan stays


def test_running_early():
    saved = apply_changes(row(start_at="2026-11-27T23:30:00+00:00"), stored())
    assert saved["change_type"] == "early"


def test_less_than_a_minute_is_the_same_time():
    assert apply_changes(row(start_at="2026-11-28T00:00:30+00:00"), stored())["change_type"] is None


def test_the_same_moment_written_differently_is_the_same_time():
    assert apply_changes(row(start_at="2026-11-27T19:00:00-05:00"), stored())["change_type"] is None


def test_a_time_change_keeps_the_original_end():
    # The site moves the end along with the start, so it mustn't move twice.
    saved = apply_changes(row(start_at="2026-11-28T01:00:00+00:00", ends_at="2026-11-28T03:00:00+00:00"), stored())
    assert saved["ends_at"] == "2026-11-28T02:00:00+00:00"


def test_venue_change():
    saved = apply_changes(row(venue="Other Hall", address="Boylston St"), stored())
    assert saved["change_type"] == "detour"
    assert saved["change_new_venue"] == "Other Hall"
    # The original venue and address stay, like the site expects.
    assert saved["venue"] == "Example Hall"
    assert saved["address"] == "Lansdowne St, Boston, MA 02215"


def test_venue_names_ignore_capitals_and_spaces():
    assert apply_changes(row(venue="  example   HALL "), stored())["change_type"] is None


def test_an_unknown_venue_is_not_a_move():
    assert apply_changes(row(venue=None), stored())["change_type"] is None


def test_the_sources_news_wins():
    saved = apply_changes(row(change_type="cancelled", start_at="2026-11-28T03:00:00+00:00"), stored())
    assert saved["change_type"] == "cancelled"
    assert saved["change_new_start"] is None
    assert saved["start_at"] == ORIGINAL


def test_a_time_change_wins_over_a_venue_change():
    saved = apply_changes(row(start_at="2026-11-28T01:00:00+00:00", venue="Other Hall"), stored())
    assert saved["change_type"] == "delayed"


def test_back_to_the_original_plan_clears_the_change():
    before = stored(change_type="delayed", change_new_start="2026-11-28T01:00:00+00:00")
    saved = apply_changes(row(), before)
    assert saved["change_type"] is None
    assert saved["change_new_start"] is None


def test_an_exhibitions_dates_just_update():
    show = {"kind": "exhibition", "start_at": "2026-11-20T05:00:00+00:00", "ends_at": "2026-12-21T05:00:00+00:00"}
    moved = {**show, "start_at": "2026-11-22T05:00:00+00:00", "ends_at": "2027-01-10T05:00:00+00:00"}
    saved = apply_changes(row(**moved), stored(**show))
    assert saved["change_type"] is None
    assert saved["start_at"] == "2026-11-22T05:00:00+00:00"
    assert saved["ends_at"] == "2027-01-10T05:00:00+00:00"


def test_an_exhibition_can_still_move():
    show = {"kind": "exhibition", "start_at": "2026-11-20T05:00:00+00:00"}
    saved = apply_changes(row(**show, venue="Other Gallery"), stored(**show))
    assert saved["change_type"] == "detour"


# ── The report line ─────────────────────────────────────────────────────


def describe(incoming, before):
    return describe_change(apply_changes(incoming, before), before)


def test_new_events_have_no_report_line():
    assert describe_change(row(), None) is None


def test_reports_a_delay_in_boston_time():
    line = describe(row(start_at="2026-11-28T02:00:00+00:00"), stored())
    assert line == 'Delayed: "Jazz night", now Fri, Nov 27, 9:00 PM'


def test_reports_each_kind_of_change():
    assert describe(row(change_type="cancelled"), stored()) == 'Cancelled: "Jazz night"'
    assert describe(row(change_type="postponed"), stored()) == 'Postponed: "Jazz night"'
    assert describe(row(venue="Other Hall"), stored()) == 'Venue change: "Jazz night", now at Other Hall'
    assert describe(row(start_at="2026-11-27T23:00:00+00:00"), stored()).startswith('Running early: "Jazz night"')


def test_only_reports_news():
    already = stored(change_type="delayed", change_new_start="2026-11-28T02:00:00+00:00")
    assert describe(row(start_at="2026-11-28T02:00:00+00:00"), already) is None


def test_reports_a_return_to_the_original_plan():
    already = stored(change_type="cancelled")
    assert describe(row(), already) == 'Back to the original plan: "Jazz night"'
