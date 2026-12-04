import { distanceMeters } from './geo'

// The same event listed by two sources (a show on both a college's
// calendar and Downtown Boston's, a concert on a venue's calendar and
// JamBase) is shown once.
//
// Two listings are the same event when their titles match (ignoring case,
// spaces and punctuation), they start within 15 minutes of each other,
// and they're within 300 m. Listings without a map pin are never merged:
// "Open mic" at 8 PM could be anywhere.

const CLOSE_MINUTES = 15
const CLOSE_METERS = 300

// Which copy to keep, best first: the host's own listing (a college or a
// venue), then a calendar that gathers other people's events, then
// ticket sites, then one someone posted here.
const GATHERERS = ['downtownboston']
const TICKET_SITES = ['jambase', 'ticketmaster']

function rank(event) {
  if (event.source === 'user') return 3
  if (TICKET_SITES.includes(event.source)) return 2
  if (GATHERERS.includes(event.source)) return 1
  return 0
}

// The better of two copies: the host's own, then one with a photo.
function better(a, b) {
  if (rank(a) !== rank(b)) return rank(a) < rank(b) ? a : b
  if (Boolean(a.imageUrl) !== Boolean(b.imageUrl)) return a.imageUrl ? a : b
  return a
}

function titleKey(title = '') {
  return title.toLowerCase().replace(/[^a-z0-9]/g, '')
}

export function isSameEvent(a, b) {
  if (a.source === b.source) return false // one source never lists twice
  if (!a.location || !b.location) return false
  if (titleKey(a.title) !== titleKey(b.title)) return false
  if (Math.abs(a.start - b.start) > CLOSE_MINUTES * 60_000) return false
  return distanceMeters(a.location, b.location) <= CLOSE_METERS
}

// The events with each duplicate shown once (the better copy), in the
// order they came.
export function dropDuplicates(events) {
  const kept = new Map() // event id -> the copy shown in its place
  const byTitle = new Map() // title key -> copies kept so far
  for (const event of events) {
    const key = titleKey(event.title)
    const same = byTitle.get(key) ?? []
    const twin = same.find((other) => isSameEvent(other, event))
    if (!twin) {
      byTitle.set(key, [...same, event])
      kept.set(event.id, event)
      continue
    }
    const winner = better(twin, event)
    if (winner === event) {
      // Shown where the first copy was, so the order doesn't jump.
      for (const [id, shown] of kept) if (shown === twin) kept.set(id, event)
      byTitle.set(key, same.map((other) => (other === twin ? event : other)))
    }
  }
  return [...kept.values()]
}
