import { longDate, shortDate } from './dates'

// When and where an event is really happening, once changed plans
// (delayed, running early, cancelled, postponed, venue change) are taken
// into account.

// The new time if the event was delayed or moved earlier.
export function actualStart(event) {
  return event.change?.newStart ?? event.start
}

// The end time, if we know it. A delay pushes the end back by the same
// amount.
export function actualEnd(event) {
  if (!event.end) return null
  const shift = actualStart(event) - event.start
  return new Date(event.end.getTime() + shift)
}

// The new venue if the event moved.
export function actualVenue(event) {
  return event.change?.type === 'detour' ? event.change.newVenue : event.venue
}

export function isCancelled(event) {
  return event.change?.type === 'cancelled'
}

// Not happening at its listed time: cancelled, or postponed with no new
// date yet.
export function isOff(event) {
  return isCancelled(event) || event.change?.type === 'postponed'
}

// Started and not over yet. Without an end time we can't tell, so no.
export function isHappening(event, now) {
  const end = actualEnd(event)
  return end !== null && actualStart(event) <= now && now < end
}

// Finished: the end has passed. Without an end time, assume two hours.
export function isOver(event, now) {
  const end =
    actualEnd(event) ?? new Date(actualStart(event).getTime() + 2 * 3600_000)
  return end <= now
}

// The last day an exhibition is on view. Its `end` is the day after.
export function lastDay(event) {
  return new Date(event.end.getTime() - 1)
}

// When an exhibition is on: "On view through Dec 20", or for one that
// hasn't opened yet, "Opens Mon, Dec 7, on view through Dec 11".
export function onViewText(event, now = new Date()) {
  const through = `through ${shortDate(lastDay(event))}`
  if (event.start > now) {
    return `Opens ${longDate(event.start)}, on view ${through}`
  }
  return `On view ${through}`
}

// The event to show next: happening now or still to come, soonest first.
// Cancelled and postponed events are skipped, and so are exhibitions,
// which aren't at a time. An event with no end time counts as over
// once it starts.
export function nextEvent(events, now) {
  let next = null
  for (const event of events) {
    if (isOff(event) || event.onView) continue
    const over = actualEnd(event) ?? actualStart(event)
    if (over <= now) continue
    if (!next || actualStart(event) < actualStart(next)) next = event
  }
  return next
}
