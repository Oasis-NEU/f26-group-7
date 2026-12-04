from venues import locate

EMMANUEL = (42.3406848, -71.1029059)


def test_known_places():
    assert locate("Boston, MA, Agganis Arena", None) == (42.3522233, -71.11773)
    assert locate("Marsh Chapel\n735 Commonwealth Avenue\nBoston", None)[0] == 42.3506624
    assert locate("BU Hillel, 213 Bay State Road", None)[0] == 42.3507568
    assert locate("COM 209", None)[0] == 42.3488446
    assert locate("Sacred Space", "Second Floor, Ell Hall")[0] == 42.3395281
    assert locate("Kennedy Cafeteria, 621 Huntington Ave, Boston", None)[0] == 42.3368244


def test_whole_words_only():
    assert locate("Comedy night", None) is None  # not "COM"


def test_campus_rooms_go_on_a_small_campus():
    assert locate("Loretto Lounge", None, EMMANUEL) == EMMANUEL
    assert locate("St. Julie Hall Dance Studio", None, EMMANUEL) == EMMANUEL


def test_never_a_campus_for_somewhere_else():
    assert locate("Ithaca, NY", None, EMMANUEL) is None
    assert locate("Lovestruck Books & Cafe", None, EMMANUEL) is None  # not a campus room
    assert locate("Loretto Lounge", None) is None  # no campus given


def test_nothing_to_go_on():
    assert locate(None, None, EMMANUEL) is None
    assert locate("Sign in to download the location", None) is None
