// The names of the sites events come from, for "View on Ticketmaster".
// Keys match events.source, which the engine sets (see engine/sources/:
// localist.py for the college calendars, ical.py for the calendar feeds).
const NAMES = {
  northeastern: 'Northeastern’s calendar',
  massart: 'MassArt’s calendar',
  suffolk: 'Suffolk’s calendar',
  emmanuel: 'Emmanuel’s calendar',
  bu: 'BU’s calendar',
  mit: 'MIT’s calendar',
  bc: 'Boston College’s calendar',
  nec: 'NEC’s calendar',
  downtownboston: 'the Downtown Boston calendar',
  fenwaycc: 'Fenway Community Center’s calendar',
  emersontheatres: 'Emerson Theatres',
  blo: 'Boston Lyric Opera',
  snell: 'Snell Library’s calendar',
  bpl: 'the Boston Public Library',
  ticketmaster: 'Ticketmaster',
}

// Sources whose link goes straight to tickets (JamBase's rules: its
// events link to the ticket link it gives, exactly).
const TICKETS = {
  jambase: 'Get tickets (via JamBase)',
}

// "View on Ticketmaster", or a general label for sources without a name.
export function sourceLinkText(source) {
  if (TICKETS[source]) return TICKETS[source]
  const name = NAMES[source]
  return name ? `View on ${name}` : 'View the original listing'
}
