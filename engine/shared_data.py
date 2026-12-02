"""The lists the website and the engine share, read from shared/ at the
top of the repo, so the two can never disagree."""

import json
from pathlib import Path

SHARED = Path(__file__).resolve().parent.parent / "shared"


def _load(name):
    return json.loads((SHARED / name).read_text(encoding="utf-8"))


# The 13 niches, in the order the site shows them.
NICHES = _load("niches.json")

# The T stops: {"name", "line", "area", "lat", "lng"}.
STOPS = _load("stops.json")
