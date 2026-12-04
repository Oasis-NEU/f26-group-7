"""Run the engine: fetch events from every source, judge them, notice
changed plans, save them, and print a report.

From the top of the repo:

    engine/.venv/bin/python engine/run.py --dry-run    look, don't save
    engine/.venv/bin/python engine/run.py              save
    engine/.venv/bin/python engine/run.py --source northeastern
"""

import argparse
import sys
import time
from collections import Counter
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone

import requests

import database
import images
import settings
from changes import BOSTON, apply_changes, describe_change
from pipeline import finish
from sources import SOURCES, NotSetUp


@dataclass
class Report:
    """What happened to one source's events."""

    name: str
    fetched: int = 0
    new: int = 0
    updated: int = 0
    changes: list = field(default_factory=list)
    skipped: Counter = field(default_factory=Counter)
    error: str | None = None
    # Why it didn't run, when it's waiting for something (like a key).
    not_set_up: str | None = None


def run_source(source, client, start, end, dry_run):
    """Fetch, judge, compare and (unless dry_run) save one source's events.
    `client` is None when there's no database, so everything counts as new.
    A failure is written in the report instead of stopping the other sources."""
    report = Report(source.NAME)
    try:
        candidates = source.fetch(start, end)
        report.fetched = len(candidates)
        rows = finish(candidates, start, end, report.skipped)

        ids = [row["source_id"] for row in rows]
        stored = database.load_stored(client, source.NAME, ids) if client else {}

        # Sources whose terms ask for our own copies of their photos.
        if getattr(source, "KEEP_IMAGE_COPIES", False) and client and not dry_run:
            images.keep_copies(client, source.NAME, rows, stored, report.skipped)

        to_save = []
        for row in rows:
            before = stored.get(row["source_id"])
            saved = apply_changes(row, before)
            if saved is None:
                report.skipped["already off when first seen"] += 1
                continue
            to_save.append(saved)
            if before is None:
                report.new += 1
            else:
                report.updated += 1
            line = describe_change(saved, before)
            if line:
                report.changes.append(line)

        if not dry_run:
            database.save(client, to_save)

        # A source that lists everything in the dates searched (the college
        # calendars) usually cancels by deleting. A saved event that's
        # missing from its listing entirely is marked cancelled. One that's
        # still listed but now filtered out is left alone.
        if getattr(source, "LISTS_EVERYTHING", False) and client:
            listed = {candidate["source_id"] for candidate in candidates}
            upcoming = database.load_upcoming(client, source.NAME, start, end)
            gone = [
                row
                for row in upcoming
                if row["source_id"] not in listed and row["change_type"] != "cancelled"
            ]
            doubt = _doubt(gone, upcoming, listed)
            if doubt:
                # Far more likely a hiccup at the source than a wave of
                # cancellations: wrongly cancelling would alert everyone
                # going. The next run checks again.
                report.changes.append(f"Skipped the cancel check: {doubt}")
            else:
                report.changes += [f'Gone from the source (marked cancelled): "{row["title"]}"' for row in gone]
                if gone and not dry_run:
                    database.mark_cancelled(client, source.NAME, [row["source_id"] for row in gone])
    except NotSetUp as reason:
        report.not_set_up = str(reason)
    except Exception as error:  # noqa: BLE001 (one source failing mustn't stop the rest)
        report.error = str(error) or type(error).__name__
    return report


# At least this many events, and more than this share of a source's
# upcoming ones, vanishing at once looks like a broken listing.
MANY_GONE = 5
GONE_SHARE = 0.3


def _doubt(gone, upcoming, listed):
    """Why the listing can't be trusted to mean "cancelled", or None."""
    if not gone:
        return None
    if not listed:
        return f"the source listed nothing, but {len(gone)} saved events are coming up"
    if len(gone) >= MANY_GONE and len(gone) > GONE_SHARE * len(upcoming):
        return f"{len(gone)} of {len(upcoming)} saved events vanished at once"
    return None


def _day(moment):
    return moment.astimezone(BOSTON).strftime("%a, %b %-d")


def _day_and_time(moment):
    return moment.astimezone(BOSTON).strftime("%a, %b %-d, %-I:%M %p")


def format_report(reports, start, end, dry_run, note=None):
    lines = [
        "Espial engine" + (": dry run, nothing saved" if dry_run else ""),
        f"Ran {_day_and_time(start)}",
        f"Events starting {_day(start)} to {_day(end)}",
    ]
    if note:
        lines.append(note)

    for report in reports:
        lines += ["", report.name]
        if report.error:
            lines.append(f"  Failed: {report.error}")
            continue
        if report.not_set_up:
            lines.append(f"  Not set up yet: {report.not_set_up}")
            continue
        kept = report.new + report.updated
        lines.append(f"  Fetched {report.fetched}")
        lines.append(f"  Kept {kept}: {report.new} new, {report.updated} already saved")
        if report.changes:
            lines.append(f"  Changed plans ({len(report.changes)}):")
            lines += [f"    {change}" for change in report.changes]
        total = sum(report.skipped.values())
        if total:
            lines.append(f"  Skipped {total}:")
            width = len(str(report.skipped.most_common(1)[0][1]))
            lines += [f"    {count:>{width}}  {reason}" for reason, count in report.skipped.most_common()]
    return "\n".join(lines)


# After the Mac wakes, Wi-Fi can take a minute to come back: look for the
# database every WAIT_EVERY seconds, up to WAIT_TRIES times, before starting.
WAIT_TRIES = 12
WAIT_EVERY = 15

# With --retry, sources that failed get one more try this much later.
RETRY_AFTER = timedelta(minutes=10)


def _wait_for_network(get=requests.get, pause=time.sleep):
    """Wait until the database answers (any answer will do), up to about 3
    minutes. True once it does; False if it never did."""
    if not settings.SUPABASE_URL:
        return True  # nothing to wait for; connecting explains what's missing
    for attempt in range(WAIT_TRIES):
        if attempt:
            pause(WAIT_EVERY)
        try:
            get(settings.SUPABASE_URL, timeout=10)
            return True
        except requests.RequestException:
            continue
    return False


def _sleep(seconds):
    time.sleep(seconds)


def _now():
    """The current time. Tests swap this for a fixed time, so they give the
    same answer on any day."""
    return datetime.now(timezone.utc).replace(microsecond=0)


def main(argv=None):
    parser = argparse.ArgumentParser(description="Fetch, judge and save events.")
    parser.add_argument("--dry-run", action="store_true", help="do everything except save")
    parser.add_argument("--source", choices=[s.NAME for s in SOURCES], help="run just one source")
    parser.add_argument(
        "--retry",
        action="store_true",
        help="wait for the network first, and try failed sources again 10 minutes later (the schedule uses this)",
    )
    args = parser.parse_args(argv)
    sources = [s for s in SOURCES if args.source in (None, s.NAME)]

    notes = []
    if args.retry and not _wait_for_network():
        notes.append("The network was still down after 3 minutes.")
    try:
        client = database.connect()
        database.check_columns(client)
    except Exception as error:  # noqa: BLE001
        if not args.dry_run:
            print(" ".join(notes + [f"Can't save: {error}. (A dry run works without Supabase.)"]) + "\n", flush=True)
            return 1
        client = None
        notes.append(f"No database ({error}), so every event counts as new.")

    start = _now()
    end = start + timedelta(days=settings.DAYS_AHEAD)
    reports = [run_source(source, client, start, end, args.dry_run) for source in sources]

    # A source that failed (often the network, a moment after waking) gets
    # one more try, a little later.
    failed = [source for source, report in zip(sources, reports) if report.error]
    if args.retry and failed:
        _sleep(RETRY_AFTER.total_seconds())
        again = {source.NAME: run_source(source, client, start, end, args.dry_run) for source in failed}
        reports = [again.get(report.name, report) for report in reports]
        names = ", ".join(source.NAME for source in failed)
        notes.append(f"Tried again 10 minutes later: {names}.")

    # Long-over events go, unless this was a dry run or just one source.
    if client and not args.dry_run and not args.source:
        try:
            deleted = database.delete_past(client, [source.NAME for source in SOURCES], start)
            if deleted:
                notes.append(f"Deleted {deleted} long-over event{'' if deleted == 1 else 's'}.")
        except Exception as error:  # noqa: BLE001
            notes.append(f"Couldn't delete past events: {error}")
        for source in SOURCES:
            if not getattr(source, "KEEP_IMAGE_COPIES", False):
                continue
            try:
                removed = images.remove_unused(client, source.NAME)
                if removed:
                    notes.append(f"Removed {removed} unused {source.NAME} photo{'' if removed == 1 else 's'}.")
            except Exception as error:  # noqa: BLE001
                notes.append(f"Couldn't tidy {source.NAME}'s photos: {error}")

    # Recorded for /admin. Failing to record doesn't undo the run, so it's
    # only a note at the end of the report.
    if client:
        try:
            database.record_runs(client, reports, start, args.dry_run)
        except Exception as error:  # noqa: BLE001
            notes.append(f"Couldn't record this run for /admin: {error}")
    # A blank line after, so reports appended to the schedule's log stay apart.
    note = "\n".join(notes) or None
    print(format_report(reports, start, end, args.dry_run, note) + "\n", flush=True)
    return 1 if any(report.error for report in reports) else 0


if __name__ == "__main__":
    sys.exit(main())
