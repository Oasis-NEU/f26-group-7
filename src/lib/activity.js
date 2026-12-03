import { EVENT_COLUMNS, toEvent } from './events'
import { isOff, isOver } from './schedule'
import { supabase } from './supabase'

// What your friends are up to: their recent Going and Interested RSVPs to
// upcoming events. The database only returns RSVPs their privacy setting
// lets you see, so a friend set to "Only me" never appears.

export const ACTIVITY_DAYS = 14
export const ACTIVITY_COUNT = 6

// "is going to" or "is interested in".
export function activityVerb(status) {
  return status === 'going' ? 'is going to' : 'is interested in'
}

// Recent RSVPs by these friends to events that haven't happened yet,
// newest first: [{ userId, status, at, event }].
export async function fetchFriendsActivity(friendIds, now = new Date()) {
  if (friendIds.length === 0) return []
  const since = new Date(now.getTime() - ACTIVITY_DAYS * 86_400_000)
  const { data, error } = await supabase
    .from('rsvps')
    .select(`user_id,status,created_at,event:events(${EVENT_COLUMNS})`)
    .in('user_id', friendIds)
    .gte('created_at', since.toISOString())
    .order('created_at', { ascending: false })
    .limit(30)
  if (error) throw error
  return pickActivity(data, now)
}

// From RSVP rows, the ones worth showing: events still published, not over
// and not cancelled or postponed, newest first, at most ACTIVITY_COUNT.
export function pickActivity(rows, now = new Date()) {
  return rows
    .filter((row) => row.event)
    .map((row) => ({
      userId: row.user_id,
      status: row.status,
      at: new Date(row.created_at),
      event: toEvent(row.event),
    }))
    .filter(({ event }) => !isOff(event) && !isOver(event, now))
    .sort((a, b) => b.at - a.at)
    .slice(0, ACTIVITY_COUNT)
}

// Friends' Going and Interested RSVPs to these events (the ones their
// privacy lets you see): [{ userId, status, eventId }].
export async function fetchFriendRsvps(friendIds, eventIds) {
  if (friendIds.length === 0 || eventIds.length === 0) return []
  const { data, error } = await supabase
    .from('rsvps')
    .select('user_id,status,event_id')
    .in('user_id', friendIds)
    .in('event_id', eventIds)
  if (error) throw error
  return data.map((row) => ({
    userId: row.user_id,
    status: row.status,
    eventId: row.event_id,
  }))
}
