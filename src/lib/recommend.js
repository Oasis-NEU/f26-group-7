import { WALK_METERS_PER_MINUTE, distanceMeters } from './geo'
import { firstName } from './names'
import { actualStart, isOff, isOver } from './schedule'
import { findStop } from './stops'

// "Recommended for you" on Home: this week's events scored by what we
// know about you, each with the reasons it was picked. It all runs here,
// from things the page already loads (the week's events, your RSVPs, the
// RSVPs your friends let you see, and what's trending), so it can't show
// anything you couldn't already see.

export const RECOMMEND_COUNT = 4
// At most this many from one niche, while there are other events to show.
export const PER_NICHE = 2
// The most reasons shown under each event.
export const REASONS_SHOWN = 2

// How much each reason counts.
const WEIGHTS = {
  niche: 3,
  friendGoing: 3, // per friend, for up to two
  friendInterested: 1.5, // per friend, for up to two
  close: 2, // a 10-minute walk or less
  near: 1, // a 20-minute walk or less
  similar: 1.5,
  trending: 1.5,
}

const nameOf = (person) => firstName(person.displayName) || person.username

// A title short enough to quote in a reason: "Like NU Orchestra, …".
export function shorten(title, most = 32) {
  if (title.length <= most) return title
  return `${title
    .slice(0, most)
    .replace(/[\s/|,:;–-]+\S*$/, '')
    .trimEnd()}…`
}

// "Ben", "Ben and Dev", "Ben and 2 friends", with "is"/"are" + `verb`.
export function friendsText(names, verb) {
  if (names.length === 1) return `${names[0]} is ${verb}`
  if (names.length === 2) return `${names[0]} and ${names[1]} are ${verb}`
  return `${names[0]} and ${names.length - 1} friends are ${verb}`
}

function walkMinutes(stop, event) {
  if (!stop || !event.location) return null
  return Math.max(
    1,
    Math.round(distanceMeters(stop, event.location) / WALK_METERS_PER_MINUTE),
  )
}

// The reasons to suggest one event, strongest first: [{ text, weight }].
export function reasonsFor(event, context) {
  const { niches, stop, friendsAt, mine, trendingIds } = context
  const reasons = []

  if (niches.includes(event.niche)) {
    reasons.push({ text: `You like ${event.niche}`, weight: WEIGHTS.niche })
  }

  const friends = friendsAt.get(event.id) ?? { going: [], interested: [] }
  if (friends.going.length > 0) {
    reasons.push({
      text: friendsText(friends.going.map(nameOf), 'going'),
      weight: WEIGHTS.friendGoing * Math.min(friends.going.length, 2),
    })
  } else if (friends.interested.length > 0) {
    reasons.push({
      text: friendsText(friends.interested.map(nameOf), 'interested'),
      weight: WEIGHTS.friendInterested * Math.min(friends.interested.length, 2),
    })
  }

  const minutes = walkMinutes(stop, event)
  if (minutes !== null && minutes <= 20) {
    reasons.push({
      text: `${minutes} min from ${stop.name}`,
      weight: minutes <= 10 ? WEIGHTS.close : WEIGHTS.near,
    })
  }

  // Like something you're into, when it isn't one of your niches already.
  if (!niches.includes(event.niche)) {
    const like =
      mine.going.find((e) => e.niche === event.niche && e.id !== event.id) ??
      mine.interested.find((e) => e.niche === event.niche && e.id !== event.id)
    if (like) {
      const into = mine.going.includes(like) ? 'going to' : 'interested in'
      reasons.push({
        text: `Like ${shorten(like.title)}, which you’re ${into}`,
        weight: WEIGHTS.similar,
      })
    }
  }

  if (trendingIds.has(event.id)) {
    reasons.push({ text: 'Trending', weight: WEIGHTS.trending })
  }

  return reasons.sort((a, b) => b.weight - a.weight)
}

// Friends' RSVPs by event: Map(eventId -> { going: [person], interested: [person] }).
// `rsvps` are [{ userId, status, eventId }]; `friends` are people.
export function friendsByEvent(rsvps, friends) {
  const people = new Map(friends.map((person) => [person.id, person]))
  const byEvent = new Map()
  for (const { userId, status, eventId } of rsvps) {
    const person = people.get(userId)
    if (!person) continue
    if (!byEvent.has(eventId)) {
      byEvent.set(eventId, { going: [], interested: [] })
    }
    const lists = byEvent.get(eventId)
    lists[status === 'going' ? 'going' : 'interested'].push(person)
  }
  return byEvent
}

// The events to recommend, best first: [{ event, reasons: [text] }].
// Leaves out events you've already said you're going to or interested in,
// exhibitions (they have their own row), and anything over or called off.
// An event needs at least one reason to be suggested.
export function recommend({
  events,
  profile,
  mine = { going: [], interested: [] },
  friendRsvps = [],
  friends = [],
  trendingIds = new Set(),
  now = new Date(),
}) {
  const context = {
    niches: profile?.favoriteNiches ?? [],
    stop: findStop(profile?.homeStop),
    friendsAt: friendsByEvent(friendRsvps, friends),
    mine,
    trendingIds,
  }
  const already = new Set(
    [...mine.going, ...mine.interested].map((event) => event.id),
  )

  const scored = events
    .filter(
      (event) =>
        !event.onView &&
        !already.has(event.id) &&
        !isOff(event) &&
        !isOver(event, now),
    )
    .map((event) => {
      const reasons = reasonsFor(event, context)
      const score = reasons.reduce((sum, reason) => sum + reason.weight, 0)
      return { event, reasons, score }
    })
    .filter(({ score }) => score > 0)
    // Best first; on a tie, whichever is sooner.
    .sort(
      (a, b) =>
        b.score - a.score || actualStart(a.event) - actualStart(b.event),
    )

  return varied(scored).map(({ event, reasons }) => ({
    event,
    reasons: reasons.slice(0, REASONS_SHOWN).map((reason) => reason.text),
  }))
}

// The best RECOMMEND_COUNT, with at most PER_NICHE from any one niche, so
// four concerts don't crowd out everything else. If that leaves gaps, the
// next best fill them anyway.
function varied(scored) {
  const picked = []
  const perNiche = new Map()
  for (const item of scored) {
    if (picked.length === RECOMMEND_COUNT) break
    const count = perNiche.get(item.event.niche) ?? 0
    if (count < PER_NICHE) {
      picked.push(item)
      perNiche.set(item.event.niche, count + 1)
    }
  }
  for (const item of scored) {
    if (picked.length === RECOMMEND_COUNT) break
    if (!picked.includes(item)) picked.push(item)
  }
  // Best first again (a fill-in can outrank a later pick).
  return picked.sort((a, b) => scored.indexOf(a) - scored.indexOf(b))
}
