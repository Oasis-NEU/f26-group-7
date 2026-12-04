import { formatTime, isSameDay } from './dates'
import { friendsText } from './recommend'
import { actualEnd, actualStart, isHappening, isOff, isOver } from './schedule'

// What Home's spotlight and rows show, from this week's events (the plain
// Home search). Each row is [{ event, notes }]: notes are the short lines
// under a card ("12 going", "Free", "Ben is going").

export const RAIL_LIMIT = 12

// Upcoming, timed (not an exhibition), not called off, soonest first.
export function upcoming(events, now = new Date()) {
  return events
    .filter((e) => !e.onView && !isOff(e) && !isOver(e, now))
    .sort((a, b) => actualStart(a) - actualStart(b))
}

// The line under a card when there's no better reason: who's going, or
// the price.
export function defaultNotes(event) {
  const notes = []
  if (event.going > 0) notes.push(`${event.going} going`)
  if (event.isFree) notes.push('Free')
  return notes
}

const card = (event, notes) => ({
  event,
  notes: notes ?? defaultNotes(event),
})

// The one event at the top of Home, and why it's there:
// { event, label, notes }, or null with nothing to show. Your top
// recommendation first (logged in), then a source's own highlight
// (soonest), then the top trending event, then the soonest event with a
// photo. Never one that's already under way: it should be worth going to.
export function pickSpotlight(
  events,
  { recommended = [], trending = [], now = new Date() } = {},
) {
  const live = upcoming(events, now).filter((e) => !isHappening(e, now))
  const ids = new Set(live.map((e) => e.id))
  const forYou = recommended.find(({ event }) => ids.has(event.id))
  if (forYou) {
    return {
      event: forYou.event,
      label: 'Recommended for you',
      notes: forYou.notes,
    }
  }
  const featured = live.find((e) => e.featured && e.imageUrl)
  if (featured) {
    return { event: featured, label: 'Featured', notes: defaultNotes(featured) }
  }
  const hot = trending.find(({ event }) => ids.has(event.id))
  if (hot) return { event: hot.event, label: 'Trending', notes: hot.notes }
  const next = live.find((e) => e.imageUrl) ?? live[0]
  return next
    ? { event: next, label: 'Coming up', notes: defaultNotes(next) }
    : null
}

// Today's events that haven't finished: on now, or starting later today.
export function tonight(events, now = new Date()) {
  return upcoming(events, now)
    .filter((e) => isSameDay(actualStart(e), now) || isHappening(e, now))
    .slice(0, RAIL_LIMIT)
    .map((e) =>
      card(e, [
        isHappening(e, now)
          ? `On now, until ${formatTime(actualEnd(e))}`
          : `Starts ${formatTime(actualStart(e))}`,
        ...defaultNotes(e),
      ]),
    )
}

// Friday 5 PM to the end of Sunday: this coming weekend, or the rest of
// it when it's already the weekend.
export function weekendRange(now = new Date()) {
  const day = now.getDay() // 0 Sunday ... 6 Saturday
  const friday = new Date(now)
  friday.setHours(17, 0, 0, 0)
  if (day === 0) friday.setDate(now.getDate() - 2)
  else if (day === 6) friday.setDate(now.getDate() - 1)
  else friday.setDate(now.getDate() + (5 - day))
  const mondayStart = new Date(friday)
  mondayStart.setDate(friday.getDate() + 3)
  mondayStart.setHours(0, 0, 0, 0)
  return { from: friday, to: mondayStart }
}

export function thisWeekend(events, now = new Date()) {
  const { from, to } = weekendRange(now)
  return upcoming(events, now)
    .filter((e) => actualStart(e) >= from && actualStart(e) < to)
    .slice(0, RAIL_LIMIT)
    .map((e) => card(e))
}

export function freeThisWeek(events, now = new Date()) {
  return upcoming(events, now)
    .filter((e) => e.isFree)
    .slice(0, RAIL_LIMIT)
    .map((e) => card(e, e.going > 0 ? [`${e.going} going`] : []))
}

// Events your friends are going to or interested in (only the RSVPs their
// privacy lets you see). `rsvps` are [{ userId, status, eventId }].
export function friendsAreGoing(events, rsvps, friends, now = new Date()) {
  const people = new Map(friends.map((f) => [f.id, f]))
  const nameOf = (p) => (p.displayName || p.username).split(' ')[0]
  return upcoming(events, now)
    .map((e) => {
      const here = rsvps.filter(
        (r) => r.eventId === e.id && people.has(r.userId),
      )
      const going = here.filter((r) => r.status === 'going')
      const list = (going.length ? going : here).map((r) =>
        nameOf(people.get(r.userId)),
      )
      if (list.length === 0) return null
      return card(e, [friendsText(list, going.length ? 'going' : 'interested')])
    })
    .filter(Boolean)
    .slice(0, RAIL_LIMIT)
}

// The niche with the most events this week, when there are enough for a
// row of its own ("Live music this week"): { niche, items } or null.
export function topNiche(events, now = new Date(), minimum = 5) {
  const counts = new Map()
  for (const e of upcoming(events, now)) {
    counts.set(e.niche, (counts.get(e.niche) ?? 0) + 1)
  }
  const [niche, count] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? []
  if (!niche || count < minimum) return null
  return {
    niche,
    items: upcoming(events, now)
      .filter((e) => e.niche === niche)
      .slice(0, RAIL_LIMIT)
      .map((e) => card(e)),
  }
}

// A lighter version of a Localist photo for small spots ("huge" is
// 750x500; "square_300" is 300x300). Other photos are left as they are.
export function imageAt(url, size) {
  if (!url || !url.includes('localist-images')) return url
  return size === 'thumb' ? url.replace('/huge/', '/square_300/') : url
}

// The chip on a card's photo: "TONIGHT · 8 PM", "TOMORROW · 7:30 PM",
// "SAT DEC 6 · 2 PM", or "ON NOW".
export function dateChip(event, now = new Date()) {
  if (isHappening(event, now)) return 'On now'
  const start = actualStart(event)
  const time = formatTime(start)
  if (isSameDay(start, now)) {
    return `${start.getHours() >= 17 ? 'Tonight' : 'Today'} · ${time}`
  }
  const tomorrow = new Date(now)
  tomorrow.setDate(now.getDate() + 1)
  if (isSameDay(start, tomorrow)) return `Tomorrow · ${time}`
  const day = start.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
  return `${day} · ${time}`
}
