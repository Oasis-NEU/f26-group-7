from collections import Counter
from types import SimpleNamespace

import pytest

import images
from fake_supabase import FakeClient

PHOTO = "https://www.jambase.com/wp-content/uploads/band-1480x832.jpg"


@pytest.fixture(autouse=True)
def project(monkeypatch):
    monkeypatch.setattr(images.settings, "SUPABASE_URL", "https://abc.supabase.co")


def answer(kind="image/jpeg", body=b"jpeg bytes", status=200):
    def raise_for_status():
        if status >= 400:
            raise RuntimeError(f"HTTP {status}")

    return SimpleNamespace(headers={"Content-Type": kind}, content=body, raise_for_status=raise_for_status)


def getter(*answers):
    calls = []
    answers = list(answers)

    def get(url, headers, timeout):
        calls.append(url)
        return answers.pop(0)

    get.calls = calls
    return get


def rows(*urls):
    return [{"source_id": str(n), "image_url": url} for n, url in enumerate(urls)]


def test_copies_a_photo_and_points_at_the_copy():
    client, skipped = FakeClient(), Counter()
    events = rows(PHOTO)
    images.keep_copies(client, "jambase", events, {}, skipped, get=getter(answer()))
    path = images.path_for("jambase", PHOTO)
    assert events[0]["image_url"] == f"https://abc.supabase.co/storage/v1/object/public/event-images/{path}"
    assert client.storage.files[path] == (b"jpeg bytes", "image/jpeg")
    assert not skipped


def test_the_same_photo_twice_is_copied_once():
    client = FakeClient()
    get = getter(answer())
    events = rows(PHOTO, PHOTO)
    images.keep_copies(client, "jambase", events, {}, Counter(), get=get)
    assert len(get.calls) == 1
    assert events[0]["image_url"] == events[1]["image_url"]


def test_a_photo_already_copied_isnt_downloaded_again():
    copy = images.public_url(images.path_for("jambase", PHOTO))
    get = getter()  # any download would fail: there are no answers
    events = rows(PHOTO)
    images.keep_copies(FakeClient(), "jambase", events, {"0": {"image_url": copy}}, Counter(), get=get)
    assert events[0]["image_url"] == copy and get.calls == []


def test_a_photo_that_cant_be_copied_is_dropped_not_hotlinked():
    skipped = Counter()
    events = rows(PHOTO, "https://example.com/page.html", "https://example.com/huge.jpg")
    get = getter(answer(status=404), answer(kind="text/html"), answer(body=b"x" * (images.MAX_BYTES + 1)))
    images.keep_copies(FakeClient(), "jambase", events, {}, skipped, get=get)
    assert [e["image_url"] for e in events] == [None, None, None]
    assert skipped == {"photo couldn't be copied (shown without one)": 3}


def test_removes_copies_no_event_uses():
    client = FakeClient([{"source": "jambase", "source_id": "1", "image_url": images.public_url("jambase/kept")}])
    client.storage.files.update({"jambase/kept": (b"", "image/jpeg"), "jambase/old": (b"", "image/jpeg"), "other/x": (b"", "image/png")})
    assert images.remove_unused(client, "jambase") == 1
    assert set(client.storage.files) == {"jambase/kept", "other/x"}
