from filters import skip_reason


def test_keeps_a_normal_event():
    assert skip_reason("Jazz night in the courtyard", "Performance") is None


def test_skips_school_business():
    assert skip_reason("Graduate Admissions Open House") == "admissions?"


def test_skips_by_event_type_too():
    assert skip_reason("Fall mixer", "Alumni") == "alumni"


def test_whole_words_only():
    # "opt" is a skip-word (work visas), but "option" is fine.
    assert skip_reason("Vegan option potluck") is None

def test_department_talks_are_skipped():
    assert skip_reason("Biology Colloquia Series: Corey Allard") == "colloqui(um|a)"
    assert skip_reason("Faculty Works in Progress in Political Science") == "faculty"
    assert skip_reason("Philosophy seminar") == "seminar"
    assert skip_reason("Distinguished Lecture on AI") is None


def test_hall_events_and_rehearsals_are_skipped():
    assert skip_reason("RA Michael Presents: Loretto Pool Tournament") == "ra"
    assert skip_reason("Marsh Chapel Choir Rehearsal") == "rehearsal"
    assert skip_reason("Ra: Egyptian sun gods, a lecture") == "ra"  # rare, and acceptable
    assert skip_reason("Opera night") is None  # whole words only
