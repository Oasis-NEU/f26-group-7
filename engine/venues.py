"""Places some sources name but don't put on the map ("Agganis Arena",
"Loretto Lounge"), with their coordinates, so their events aren't skipped
for having no location.

Coordinates come from OpenStreetMap (© OpenStreetMap contributors, ODbL),
looked up once by hand through its Nominatim search (December 2026). To add
a place: look it up at https://nominatim.openstreetmap.org, add a line, and
add a test in tests/test_venues.py.
"""

import re

# (patterns that name the place, lat, lng). Patterns are matched against the
# listing's place and address, lowercased, as whole words.
VENUES = [
    # Boston University
    ([r"agganis arena"], 42.3522233, -71.1177300),
    ([r"case gym", r"case (athletic|physical education) center", r"walter brown arena"], 42.3540666, -71.1203071),
    ([r"marsh chapel", r"735 commonwealth"], 42.3506624, -71.1064383),
    ([r"bu hillel", r"213 bay state"], 42.3507568, -71.1031457),
    ([r"808 gallery", r"808 commonwealth"], 42.3501316, -71.1114010),
    ([r"stone gallery", r"855 commonwealth", r"cfa( room)? \d+"], 42.3512936, -71.1138767),
    ([r"com \d+", r"college of communication", r"640 commonwealth"], 42.3488446, -71.1023183),
    # Northeastern
    ([r"matthews arena", r"238 st\.? botolph", r"238 saint botolph"], 42.3417680, -71.0844710),
    ([r"cabot (center|cage|physical education center)", r"400 huntington"], 42.3395251, -71.0897007),
    ([r"ell hall", r"blackman auditorium", r"346 huntington"], 42.3395281, -71.0878830),
    # NEC
    ([r"jordan hall", r"30 gainsborough"], 42.3410873, -71.0862053),
    # MassArt
    ([r"kennedy cafeteria", r"621 huntington"], 42.3368244, -71.0993086),
    # Boston Public Library's Central Library (coordinates from the library's own feed)
    ([r"boston public library central", r"central library in copley", r"bpl central"], 42.3494163, -71.0788285),
]

# A listing that names another town ("Ithaca, NY": an away game) is never
# placed on a campus.
ELSEWHERE = re.compile(r"\b(?!boston\b)[a-z][a-z .]+,\s*(ma|ny|ct|nh|ri|vt|me|nj|pa)\b")
# Words that mean a room or building on a campus, when nothing else fits.
ON_CAMPUS = re.compile(r"\b(lounge|hall|library|atrium|studio|chapel|room|gym|quad|auditorium|center)\b")


def locate(venue, address, campus=None):
    """(lat, lng) for a place a source didn't map, or None.

    Known places first. Then, for a source with a small campus, a place that
    sounds like one of its rooms ("Loretto Lounge") is put at the campus.
    """
    text = " ".join(t for t in (venue, address) if t).lower()
    if not text:
        return None
    for patterns, lat, lng in VENUES:
        if any(re.search(rf"\b{pattern}\b", text) for pattern in patterns):
            return lat, lng
    if campus and not ELSEWHERE.search(text) and ON_CAMPUS.search(text):
        return campus
    return None
