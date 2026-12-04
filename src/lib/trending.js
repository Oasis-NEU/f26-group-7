import { dropDuplicates } from './duplicates'
import { EVENT_COLUMNS, toEvent } from './events'
import { WALK_METERS_PER_MINUTE, distanceMeters } from './geo'
import { isOff, isOver } from './schedule'
import { findStop } from './stops'
import { supabase } from './supabase'

// "Trending this week" on Home: upcoming events people are into, from
// counts across everyone (migration 0015). Only counts, never who.

export const TRENDING_COUNT = 4
// "Near your stop" means within this walk.
export const NEAR_MINUTES = 15

// One trending event's counts, in the shape pages use.
export function toTrend(row) {
  return {
    eventId: row.event_id,
    going: row.going,
    recentRsvps: row.recent_rsvps,
    recentSaves: row.recent_saves,
    recentShares: row.recent_shares,
  }
}

// Trending events in the next week, most interest first:
// [{ event, going, recentRsvps, recentSaves, recentShares }].
export async function fetchTrending() {
  const { data, error } = await supabase.rpc('trending_events', { days: 7 })
  if (error) throw error
  const trends = data.map(toTrend)
  if (trends.length === 0) return []

  const events = await supabase
    .from('events')
    .select(EVENT_COLUMNS)
    .in(
      'id',
      trends.map((trend) => trend.eventId),
    )
  if (events.error) throw events.error
  const byId = new Map(events.data.map((row) => [row.id, toEvent(row)]))
  // One event listed by two sources trends once (the better copy).
  const shown = new Set(dropDuplicates([...byId.values()]))
  return trends
    .filter((trend) => shown.has(byId.get(trend.eventId)))
    .map((trend) => ({ ...trend, event: byId.get(trend.eventId) }))
}

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

// Why it's trending: "12 going · 4 saved this week · Shared 2 times".
export function trendText({ going, recentSaves, recentShares }) {
  const parts = []
  if (going > 0) parts.push(`${going} going`)
  if (recentSaves > 0) parts.push(`${recentSaves} saved this week`)
  if (recentShares > 0) parts.push(`Shared ${count(recentShares, 'time')}`)
  return parts.join(' · ') || 'People are interested'
}

// The trending events to show: still on, not exhibitions, the top few.
// With a home stop, the ones within a 15-minute walk when there are any:
// { near: true, items } or { near: false, items }.
export function pickTrending(trending, homeStop, now = new Date()) {
  const live = trending.filter(
    ({ event }) => !event.onView && !isOff(event) && !isOver(event, now),
  )
  const stop = findStop(homeStop)
  if (stop) {
    const near = live.filter(
      ({ event }) =>
        event.location &&
        distanceMeters(stop, event.location) <=
          NEAR_MINUTES * WALK_METERS_PER_MINUTE,
    )
    if (near.length > 0) {
      return { near: true, items: near.slice(0, TRENDING_COUNT) }
    }
  }
  return { near: false, items: live.slice(0, TRENDING_COUNT) }
}
