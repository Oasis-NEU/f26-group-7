"""Reading and saving events in Supabase.

Uses the secret key, which can change anything in the database (the site's
security rules don't apply to it). It only ever lives in engine/.env.
"""

import settings

# What change detection compares against.
STORED_COLUMNS = (
    "source_id,start_at,ends_at,venue,address,"
    "change_type,change_new_start,change_new_venue"
)

# Rows per request, to keep each request a reasonable size.
BATCH = 100


def connect():
    """A Supabase connection, or a clear error naming the missing keys."""
    missing = [name for name in ("SUPABASE_URL", "SUPABASE_SECRET_KEY") if not getattr(settings, name)]
    if missing:
        raise RuntimeError(f"{' and '.join(missing)} missing from engine/.env")

    from supabase import create_client  # only needed once there are keys

    return create_client(settings.SUPABASE_URL, settings.SUPABASE_SECRET_KEY)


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
