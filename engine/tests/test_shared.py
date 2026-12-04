from niches import KEYWORDS, LAST_RESORT
from shared_data import NICHES, STOPS

LINES = {"GL B", "GL C", "GL D", "GL E", "GL", "RL", "OL", "BL"}


GUESSABLE = set(KEYWORDS) | set(LAST_RESORT)


def test_every_keyword_niche_is_a_real_niche():
    assert GUESSABLE <= set(NICHES)


def test_every_niche_can_be_guessed():
    assert set(NICHES) <= GUESSABLE


def test_stops_have_what_the_engine_needs():
    assert len(STOPS) == 16
    for stop in STOPS:
        assert stop["line"] in LINES
        assert 42.3 < stop["lat"] < 42.4
        assert -71.2 < stop["lng"] < -71.0
