import { dayLabel, formatTime } from './dates'
import { EVENT_COLUMNS, toEvent } from './events'
import { fetchPeople } from './friends'
import { actualStart } from './schedule'
import { changeMessage } from './status'
import { supabase } from './supabase'
import { afterDrop } from './realtime'

// Notifications (migration 0014). The database makes them; people can
// only read their own, mark them read, and switch kinds off in Settings.

// Every kind, in the order Settings lists them.
export const NOTIFICATION_KINDS = [
  { kind: 'friend_request', label: 'Friend requests' },
  { kind: 'friend_accepted', label: 'When someone accepts your request' },
  { kind: 'added_to_chat', label: 'Being added to a group or plan' },
  { kind: 'event_changed', label: 'Changes to events you’re into' },
  { kind: 'friend_going', label: 'Friends going to events you’re into' },
  { kind: 'reminder', label: 'Reminders before events you’re going to' },
  { kind: 'event_reviewed', label: 'Events you posted being approved' },
]

// Whether a kind is on in someone's settings (anything but false is on).
export function isOn(prefs, kind) {
  return (prefs ?? {})[kind] !== false
}

export function toNotification(row, people) {
  return {
    id: row.id,
    kind: row.kind,
    actor: row.actor_id ? (people.get(row.actor_id) ?? null) : null,
    event: row.event ? toEvent(row.event) : null,
    chatId: row.conversation_id,
    detail: row.detail,
    createdAt: new Date(row.created_at),
    read: row.read_at !== null,
  }
}

const nameOf = (person) =>
  person ? person.displayName || person.username : 'Someone'

// An event change, as the database saves it in `detail`:
// "<type>:<new time>:<new venue>", where the time looks like
// "2026-12-05 21:00:00+00" (it has colons of its own) and either part can
// be empty.
const CHANGE =
  /^([a-z]+):(\d{4}-\d{2}-\d{2} [\d:.]+(?:[+-]\d{2}(?::?\d{2})?)?)?:(.*)$/s

export function changeFrom(detail) {
  const match = CHANGE.exec(detail ?? '')
  if (!match) return { type: detail ?? '', newStart: null, newVenue: null }
  const [, type, time, venue] = match
  // "2026-12-05 21:00:00+00" -> "2026-12-05T21:00:00+00:00", which every
  // browser reads.
  const iso = time?.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00')
  return {
    type,
    newStart: iso ? new Date(iso) : null,
    newVenue: venue || null,
  }
}

// What a notification says, and where it goes: { text, to }.
export function describe(notification) {
  const { kind, actor, event, chatId, detail } = notification
  const title = event?.title ?? 'An event'
  const toEvent = event ? `/events/${event.id}` : '/'
  const toActor = actor?.username ? `/u/${actor.username}` : '/friends'

  switch (kind) {
    case 'friend_request':
      return {
        text: `${nameOf(actor)} wants to be your friend`,
        to: '/friends',
      }
    case 'friend_accepted':
      return {
        text: `${nameOf(actor)} accepted your friend request`,
        to: toActor,
      }
    case 'added_to_chat':
      return {
        text:
          detail === 'plan'
            ? `${nameOf(actor)} invited you to a plan`
            : `${nameOf(actor)} added you to a group`,
        to: chatId ? `/messages/${chatId}` : '/messages',
      }
    case 'event_changed':
      return {
        text: `${title}: ${changeMessage(changeFrom(detail))}`,
        to: toEvent,
      }
    case 'friend_going':
      return { text: `${nameOf(actor)} is going to ${title} too`, to: toEvent }
    case 'reminder': {
      if (!event)
        return { text: 'An event you’re going to is coming up', to: '/profile' }
      const start = actualStart(event)
      const when = `${dayLabel(start)} at ${formatTime(start)}`
      return {
        text:
          detail === '2h'
            ? `${title} starts soon (${formatTime(start)})`
            : `Reminder: ${title}, ${when}`,
        to: toEvent,
      }
    }
    case 'event_reviewed':
      return detail === 'published'
        ? { text: `Your event “${title}” is live`, to: toEvent }
        : { text: `Your event “${title}” wasn’t approved`, to: '/profile' }
    default:
      return { text: 'Something new', to: '/' }
  }
}

// Your latest notifications, newest first.
export async function fetchNotifications() {
  const { data, error } = await supabase
    .from('notifications')
    .select(
      `id,kind,actor_id,conversation_id,detail,created_at,read_at,event:events(${EVENT_COLUMNS})`,
    )
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) throw error
  const actorIds = [...new Set(data.map((row) => row.actor_id).filter(Boolean))]
  const people = new Map(
    (await fetchPeople(actorIds)).map((person) => [person.id, person]),
  )
  return data.map((row) => toNotification(row, people))
}

// How many you haven't read.
export async function fetchUnreadNotifications() {
  const { count, error } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .is('read_at', null)
  if (error) throw error
  return count ?? 0
}

export async function markAllNotificationsRead() {
  const { error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .is('read_at', null)
  if (error) throw error
}

let channels = 0

// Calls onChange when you get a notification. Returns a function that stops
// listening.
export function watchNotifications(onChange) {
  channels += 1
  const channel = supabase
    .channel(`notifications-${channels}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'notifications' },
      () => onChange(),
    )
    .subscribe(afterDrop(onChange))
  return () => supabase.removeChannel(channel)
}
