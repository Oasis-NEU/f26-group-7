"""Our own copies of event photos, for sources whose terms ask a public site
not to load images from them (JamBase: "cache them rather than
hotlinking"). A source opts in with KEEP_IMAGE_COPIES = True.

Each photo is downloaded once, saved in Supabase Storage (the public
"event-images" bucket, migration 0020) and the event points at the copy.
Its name comes from the original address, so the same photo (an artist
playing twice) is saved once, and a photo the source changes is saved
again. Copies no event uses any more are removed after each run.
"""

import hashlib

import requests

import settings

BUCKET = "event-images"
MAX_BYTES = 5 * 1024 * 1024  # the bucket's own limit
TYPES = ("image/jpeg", "image/png", "image/webp", "image/gif")
USER_AGENT = "Espial event engine (student project; github.com/Oasis-NEU/f26-group-7)"
# Copies never change (a changed photo gets a new name), so browsers may
# keep them for a year.
CACHE_SECONDS = str(365 * 24 * 3600)


def path_for(source, url):
    """Where the copy of this photo goes: "jambase/<hash of its address>"."""
    return f"{source}/{hashlib.sha256(url.encode()).hexdigest()[:32]}"


def public_url(path):
    return f"{settings.SUPABASE_URL.rstrip('/')}/storage/v1/object/public/{BUCKET}/{path}"


def is_copy(url):
    return bool(url) and url.startswith(public_url(""))


def _download(url, get):
    """(bytes, content type), or None when it isn't a photo we can keep."""
    response = get(url, headers={"User-Agent": USER_AGENT}, timeout=20)
    response.raise_for_status()
    kind = response.headers.get("Content-Type", "").split(";")[0].strip().lower()
    body = response.content
    if kind not in TYPES or not body or len(body) > MAX_BYTES:
        return None
    return body, kind


def keep_copies(client, source, rows, stored, skipped, get=requests.get):
    """Point each row's image_url at our copy, saving copies of photos that
    aren't saved yet. `stored` is the saved rows by source_id (to skip
    photos already copied). A photo that can't be copied is dropped (the
    site shows a poster instead), counted in `skipped`."""
    bucket = client.storage.from_(BUCKET)
    done = {}  # original address -> our copy's address, this run
    for row in rows:
        url = row.get("image_url")
        if not url or is_copy(url):
            continue
        path = path_for(source, url)
        ours = public_url(path)
        before = stored.get(row["source_id"]) or {}
        if url in done or before.get("image_url") == ours:
            row["image_url"] = done.get(url, ours)
            continue
        try:
            photo = _download(url, get)
            if photo is None:
                raise ValueError("not a photo we can keep")
            body, kind = photo
            bucket.upload(
                path,
                body,
                {"content-type": kind, "upsert": "true", "cache-control": CACHE_SECONDS},
            )
            done[url] = ours
            row["image_url"] = ours
        except Exception:  # noqa: BLE001 (a missing photo mustn't stop the event)
            done[url] = None
            row["image_url"] = None
            skipped["photo couldn't be copied (shown without one)"] += 1


def remove_unused(client, source):
    """Delete this source's copies that no saved event uses any more (its
    past events were deleted, or a photo changed). Returns how many."""
    used = {
        row["image_url"]
        for row in client.table("events").select("image_url").eq("source", source).execute().data
        if row["image_url"]
    }
    bucket = client.storage.from_(BUCKET)
    names, offset = [], 0
    while True:
        page = bucket.list(source, {"limit": 100, "offset": offset})
        names += [item["name"] for item in page]
        if len(page) < 100:
            break
        offset += 100
    unused = [f"{source}/{name}" for name in names if public_url(f"{source}/{name}") not in used]
    for start in range(0, len(unused), 100):
        bucket.remove(unused[start : start + 100])
    return len(unused)
