import geocode
import pytest


class FakeResponse:
    def __init__(self, data, status_code=200):
        self._data = data
        self.status_code = status_code

    def raise_for_status(self):
        if self.status_code >= 400:
            import requests

            raise requests.HTTPError(str(self.status_code))

    def json(self):
        return self._data


@pytest.fixture(autouse=True)
def fresh_cache(tmp_path, monkeypatch):
    """Each test gets an empty cache file of its own (never the real one)."""
    monkeypatch.setattr(geocode, "CACHE_FILE", tmp_path / "geocache.json")
    monkeypatch.setattr(geocode, "_cache", None)
    monkeypatch.setattr(geocode, "_last_request", None)


def test_tidies_addresses_for_searching():
    assert geocode._key("1282 Boylston St #123, Boston, MA, 02115, United States") == "1282 boylston st, boston, ma, 02115"
    assert geocode._key("450 Washington st, Boston, M, 02111, United States") == "450 washington st, boston, ma, 02111"
    assert geocode._key("10 Boylston Place Suite 4, Boston") == "10 boylston place, boston"
    # Whole words only: "Steuart" isn't "Ste".
    assert geocode._key("1 Steuart St, Boston") == "1 steuart st, boston"


def test_only_street_addresses_are_looked_up():
    calls = []
    assert geocode.geocode("Loretto Lounge", get=lambda *a, **k: calls.append(1)) is None
    assert geocode.geocode("MA", get=lambda *a, **k: calls.append(1)) is None
    assert calls == []


def test_looks_up_once_and_remembers():
    calls = []

    def get(url, params, headers, timeout):
        calls.append(params["q"])
        assert "Espial" in headers["User-Agent"]
        assert params["bounded"] == 1
        return FakeResponse([{"lat": "42.35", "lon": "-71.06"}])

    assert geocode.geocode("106 Boylston Street, Boston", get=get) == (42.35, -71.06)
    assert geocode.geocode("106  Boylston Street, Boston", get=get) == (42.35, -71.06)
    assert calls == ["106 boylston street, boston"]
    assert geocode.CACHE_FILE.exists()


def test_remembers_addresses_it_couldnt_find():
    calls = []

    def get(url, params, headers, timeout):
        calls.append(1)
        return FakeResponse([])

    assert geocode.geocode("1 Nowhere Lane, Boston", get=get) is None
    assert geocode.geocode("1 Nowhere Lane, Boston", get=get) is None
    assert calls == [1]


def test_waits_a_second_between_lookups():
    waits = []
    times = iter([0.0, 0.2, 0.2, 5.0])

    def get(url, params, headers, timeout):
        return FakeResponse([{"lat": "42.35", "lon": "-71.06"}])

    geocode.geocode("1 A Street, Boston", get=get, pause=waits.append, clock=lambda: next(times))
    geocode.geocode("2 B Street, Boston", get=get, pause=waits.append, clock=lambda: next(times))
    assert waits == [pytest.approx(0.9)]


def test_a_failed_lookup_is_tried_again_next_time():
    import requests

    def down(url, params, headers, timeout):
        raise requests.ConnectionError("offline")

    assert geocode.geocode("3 C Street, Boston", get=down) is None
    assert "3 c street, boston" not in geocode._load()
