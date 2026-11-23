"""Where events come from.

Each source is one file in this folder with:

    NAME                the value saved in events.source ("ticketmaster")
    fetch(start, end)   the source's events starting between two times,
                        as a list of standard candidates

A standard candidate is a dict the rest of the engine understands,
whatever the source. Only `title`, `texts`, `start_at`, `source` and
`source_id` are required; leave out (or set to None) anything unknown.

    title         the event's name
    texts         words to judge it by: skip-words and niche guessing
                  (usually the name and the source's own categories)
    start_at      when it starts, as ISO text with a time zone
    ends_at       when it ends, if known
    venue         the place's name
    address       its street address
    lat, lng      where it is; events without these are skipped for now
    description   a few sentences about it
    image_url     a picture
    price_min     the cheapest ticket, in dollars (0 when free)
    price_max     the dearest ticket
    adults_only   True for 21+
    niche         the niche, when the source can tell (otherwise guessed)
    status        None, "cancelled" or "postponed", if the source says so
    skip          a reason the source rules it out ("sports"), counted in
                  the run report
    source        NAME
    source_id     the source's own id for the event, never changing
    source_url    the event's page on the source's site

To add a source: write a new file here with NAME and fetch(), add it to
SOURCES below, and add tests for it in engine/tests/. Nothing else in
the engine needs to change.
"""

from . import ticketmaster

SOURCES = [ticketmaster]
