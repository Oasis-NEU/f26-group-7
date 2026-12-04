"""Reading and saving events in Supabase.

Uses the secret key, which can change anything in the database (the site's
security rules don't apply to it). It only ever lives in engine/.env.
"""

from datetime import datetime, timedelta

import settings

# What change detection compares against (and image_url, so a photo
# that's already copied isn't copied again; see images.py).
STORED_COLUMNS = (
    "source_id,start_at,ends_at,venue,address,image_url,"
    "change_type,change_new_start,change_new_venue"
)

# What's needed to spot saved events that vanished from their source.
UPCOMING_COLUMNS = "source_id,title,start_at,ends_at,kind,change_type,change_new_start"

# Every column the engine saves (pipeline.finish's rows), checked before a
# run so a migration that hasn't been run yet fails with one clear line.
SAVED_COLUMNS = (
    "title,niche,kind,description,image_url,venue,address,lat,lng,"
    "start_at,ends_at,price_min,price_max,is_free,adults_only,featured,"
    "change_type,change_new_start,change_new_venue,source,source_id,"
    "source_url,stop,line,neighborhood,walk_minutes"
)

# Past events are kept this long (for "went to" history), then deleted.
KEEP_PAST = timedelta(days=90)

# Sources whose terms say to keep only upcoming events: deleted once over.
UPCOMING_ONLY = ("ticketmaster",)

# A delayed event's new time can be days from its original one, which is
# what start_at holds. Look this far either side, then check the real time.
MARGIN = timedelta(days=7)

# Rows per request, to keep each request a reasonable size.
BATCH = 100


def connect():
    """A Supabase connection, or a clear error naming the missing keys."""
    missing = [name for name in ("SUPABASE_URL", "SUPABASE_SECRET_KEY") if not getattr(settings, name)]
    if missing:
        raise RuntimeError(f"{' and '.join(missing)} missing from engine/.env")

    from supabase import create_client  # only needed once there are keys

    return create_client(settings.SUPABASE_URL, settings.SUPABASE_SECRET_KEY)


def check_columns(client):
    """Fail clearly when the database is missing a column the engine saves,
    which means a migration in supabase/migrations hasn't been run yet."""
    try:
        client.table("events").select(SAVED_COLUMNS).limit(1).execute()
    except Exception as error:
        message = getattr(error, "message", None) or str(error)
        if "does not exist" in message:
            raise RuntimeError(
                f"The database is behind the engine ({message}). "
                "Run the newest migration in supabase/migrations, then try again."
            ) from error
        raise


def _delete_over(client, sources, cutoff):
    """Delete these sources' events that were over before cutoff."""
    at = cutoff.isoformat()
    deleted = 0
    for over in (
        lambda query: query.lt("ends_at", at),
        # No end time: over once it's started.
        lambda query: query.is_("ends_at", "null").lt("start_at", at),
    ):
        query = client.table("events").delete().in_("source", list(sources))
        deleted += len(over(query).execute().data or [])
    return deleted


def delete_past(client, sources, now):
    """Delete the engine's own events that are long over: ended more than
    KEEP_PAST ago (or started then, with no end time), and UPCOMING_ONLY
    sources' events as soon as they're over. Never touches events people
    posted. Their RSVPs, saves and notifications go with them; chats keep
    the message without the event. Returns how many were deleted."""
    deleted = _delete_over(client, sources, now - KEEP_PAST)
    upcoming_only = [name for name in sources if name in UPCOMING_ONLY]
    if upcoming_only:
        deleted += _delete_over(client, upcoming_only, now)
    return deleted


def _batches(items):
    for i in range(0, len(items), BATCH):
        yield items[i : i + BATCH]


def load_stored(client, source, source_ids):
    """The saved rows for these events from one source, by source_id."""
    stored = {}
    for ids in _batches(list(source_ids)):
        result = (
            client.table("events")
            .select(STORED_COLUMNS)
            .eq("source", source)
            .in_("source_id", ids)
            .execute()
        )
        for row in result.data:
            stored[row["source_id"]] = row
    return stored


def save(client, rows):
    """Insert new events and update saved ones in one step (an "upsert"),
    matching on (source, source_id): the unique rule from migration 0004.
    Only the columns in the rows change, so going, status and submitted_by
    are left alone."""
    for batch in _batches(rows):
        client.table("events").upsert(batch, on_conflict="source,source_id").execute()


def _actual_start(row):
    """When it's really starting: the new time if delayed or early."""
    return datetime.fromisoformat(row["change_new_start"] or row["start_at"])


def load_upcoming(client, source, start, end):
    """One source's saved events it should still list: ones that really
    start between start and end (the new time if delayed or early), and
    exhibitions on view at any point in them."""
    events = (
        client.table("events")
        .select(UPCOMING_COLUMNS)
        .eq("source", source)
        .eq("kind", "event")
        .gte("start_at", (start - MARGIN).isoformat())
        .lt("start_at", (end + MARGIN).isoformat())
        .execute()
        .data
    )
    exhibitions = (
        client.table("events")
        .select(UPCOMING_COLUMNS)
        .eq("source", source)
        .eq("kind", "exhibition")
        .gt("ends_at", start.isoformat())
        .lt("start_at", end.isoformat())
        .execute()
        .data
    )
    return [row for row in events if start <= _actual_start(row) < end] + exhibitions


def mark_cancelled(client, source, source_ids):
    """Mark these saved events from one source as cancelled."""
    cancelled = {"change_type": "cancelled", "change_new_start": None, "change_new_venue": None}
    for ids in _batches(list(source_ids)):
        client.table("events").update(cancelled).eq("source", source).in_("source_id", ids).execute()



def record_runs(client, reports, started, dry_run):
    """Write each source's report to engine_runs (migration 0015), so the
    site's /admin page can show how the engine is doing."""
    rows = [
        {
            "source": report.name,
            "started_at": started.isoformat(),
            "dry_run": dry_run,
            "fetched": report.fetched,
            "kept": report.new + report.updated,
            "added": report.new,
            "updated": report.updated,
            "changes": report.changes,
            "skipped": dict(report.skipped),
            "error": report.error,
            "not_set_up": report.not_set_up,
        }
        for report in reports
    ]
    if rows:
        client.table("engine_runs").insert(rows).execute()
