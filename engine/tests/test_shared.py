from niches import KEYWORDS, LAST_RESORT
from shared_data import NICHES, STOPS

LINES = {"GL B", "GL C", "GL D", "GL E", "GL", "RL", "OL", "BL"}


GUESSABLE = set(KEYWORDS) | set(LAST_RESORT)


def test_every_keyword_niche_is_a_real_niche():
    assert GUESSABLE <= set(NICHES)


def test_every_niche_can_be_guessed():
    assert set(NICHES) <= GUESSABLE


def test_stops_have_what_the_engine_needs():
    # Every subway station (scripts/fetch-stops.js): about 124.
    assert len(STOPS) > 100
    assert len({stop["name"] for stop in STOPS}) == len(STOPS)
    for stop in STOPS:
        assert stop["line"] in LINES
        assert set(stop["lines"]) <= LINES and stop["line"] in stop["lines"] or stop["line"] == "GL"
        assert 42.2 < stop["lat"] < 42.45  # Braintree to Malden
        assert -71.26 < stop["lng"] < -70.98  # Riverside to Wonderland
