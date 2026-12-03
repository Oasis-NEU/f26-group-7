"""Run the engine: fetch events from every source, judge them, notice
changed plans, save them, and print a report.

From the top of the repo:

    engine/.venv/bin/python engine/run.py --dry-run    look, don't save
    engine/.venv/bin/python engine/run.py              save
    engine/.venv/bin/python engine/run.py --source northeastern
"""

import argparse
import sys
from collections import Counter
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone

import database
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
            gone = [
                row
                for row in database.load_upcoming(client, source.NAME, start, end)
                if row["source_id"] not in listed and row["change_type"] != "cancelled"
            ]
            report.changes += [f'Gone from the source (marked cancelled): "{row["title"]}"' for row in gone]
            if gone and not dry_run:
                database.mark_cancelled(client, source.NAME, [row["source_id"] for row in gone])
    except NotSetUp as reason:
        report.not_set_up = str(reason)
    except Exception as error:  # noqa: BLE001 (one source failing mustn't stop the rest)
        report.error = str(error) or type(error).__name__
    return report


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


def _now():
    """The current time. Tests swap this for a fixed time, so they give the
    same answer on any day."""
    return datetime.now(timezone.utc).replace(microsecond=0)


def main(argv=None):
    parser = argparse.ArgumentParser(description="Fetch, judge and save events.")
    parser.add_argument("--dry-run", action="store_true", help="do everything except save")
    parser.add_argument("--source", choices=[s.NAME for s in SOURCES], help="run just one source")
    args = parser.parse_args(argv)
    sources = [s for s in SOURCES if args.source in (None, s.NAME)]

    note = None
    try:
        client = database.connect()
    except Exception as error:  # noqa: BLE001
        if not args.dry_run:
            print(f"Can't save: {error}. (A dry run works without Supabase.)")
            return 1
        client = None
        note = f"No database ({error}), so every event counts as new."

    start = _now()
    end = start + timedelta(days=settings.DAYS_AHEAD)
    reports = [run_source(source, client, start, end, args.dry_run) for source in sources]

    # Recorded for /admin. Failing to record doesn't undo the run, so it's
    # only a note at the end of the report.
    if client:
        try:
            database.record_runs(client, reports, start, args.dry_run)
        except Exception as error:  # noqa: BLE001
            note = (note + "\n" if note else "") + f"Couldn't record this run for /admin: {error}"
    # A blank line after, so reports appended to the schedule's log stay apart.
    print(format_report(reports, start, end, args.dry_run, note) + "\n", flush=True)
    return 1 if any(report.error for report in reports) else 0


if __name__ == "__main__":
    sys.exit(main())
