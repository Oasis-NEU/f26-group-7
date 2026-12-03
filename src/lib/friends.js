import { EVENT_COLUMNS, toEvent } from './events'
import { upcoming } from './myEvents'
import { supabase } from './supabase'

// Friends, friend requests, finding people, and seeing their plans.
// The database decides who may see what (migration 0010): friend requests
// are only visible to the two people in them, and someone's RSVPs only to
// the people their privacy setting allows.

// The profile columns anyone may read (migration 0005).
const PUBLIC_COLUMNS =
  'id,username,display_name,avatar_url,bio,school,favorite_niches'

// One person's public profile, in the shape pages use.
export function toPerson(row) {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    bio: row.bio,
    school: row.school,
    favoriteNiches: row.favorite_niches ?? [],
  }
}

// The other person in a friend request.
function otherId(row, myId) {
  return row.requester_id === myId ? row.addressee_id : row.requester_id
}

// How you're linked to someone, from your friend requests:
// 'friends', 'sent' (you asked them), 'received' (they asked you) or
// 'none'.
export function connection(friendships, myId, theirId) {
  const row = friendships.find(
    (f) => otherId(f, myId) === theirId && myId !== theirId,
  )
  if (!row) return 'none'
  if (row.status === 'accepted') return 'friends'
  return row.requester_id === myId ? 'sent' : 'received'
}

// People by id (in no particular order).
export async function fetchPeople(ids) {
  if (ids.length === 0) return []
  const { data, error } = await supabase
    .from('profiles')
    .select(PUBLIC_COLUMNS)
    .in('id', ids)
  if (error) throw error
  return data.map(toPerson)
}

const byName = (a, b) =>
  (a.displayName || a.username).localeCompare(b.displayName || b.username)

// Your friend requests and friends:
// { friendships (the rows, for connection()), friends, received, sent }
export async function fetchMyCircle(myId) {
  const { data, error } = await supabase
    .from('friendships')
    .select('requester_id,addressee_id,status')
  if (error) throw error

  const people = await fetchPeople(data.map((row) => otherId(row, myId)))
  const person = (row) => people.find((p) => p.id === otherId(row, myId))
  const pick = (test) => data.filter(test).map(person).filter(Boolean)

  return {
    friendships: data,
    friends: pick((row) => row.status === 'accepted').sort(byName),
    received: pick(
      (row) => row.status === 'pending' && row.addressee_id === myId,
    ),
    sent: pick((row) => row.status === 'pending' && row.requester_id === myId),
  }
}

export async function sendRequest(myId, theirId) {
  const { error } = await supabase
    .from('friendships')
    .insert({ requester_id: myId, addressee_id: theirId })
  if (error?.code === '23505') {
    // The "one request per pair" rule: one of you already asked.
    throw new Error('There’s already a request between you two.')
  }
  if (error) throw error
}

export async function acceptRequest(myId, theirId) {
  const { error } = await supabase
    .from('friendships')
    .update({ status: 'accepted' })
    .eq('requester_id', theirId)
    .eq('addressee_id', myId)
  if (error) throw error
}

// Declining, cancelling and unfriending are all the same: the request
// between you two is deleted, whichever of you sent it.
export async function removeFriendship(myId, theirId) {
  const { error } = await supabase
    .from('friendships')
    .delete()
    .or(
      `and(requester_id.eq.${myId},addressee_id.eq.${theirId}),` +
        `and(requester_id.eq.${theirId},addressee_id.eq.${myId})`,
    )
  if (error) throw error
}

// What someone typed, kept to letters, numbers, spaces and underscores, so
// it can't change the search itself. At most 40 characters.
export function cleanSearch(text) {
  return text
    .replace(/[^\p{L}\p{N} _]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40)
}

// Finding people. Typing a name (2 letters or more) searches usernames and
// names at every school; otherwise `school` lists the people at a school,
// or everyone when it's empty. At most 20, by username. Leaves you out,
// and people who haven't picked a username yet.
export async function searchPeople({ text = '', school = '' }, myId) {
  const words = cleanSearch(text)

  let query = supabase
    .from('profiles')
    .select(PUBLIC_COLUMNS)
    .not('username', 'is', null)
    .neq('id', myId)
  if (words.length >= 2) {
    query = query.or(`username.ilike.*${words}*,display_name.ilike.*${words}*`)
  } else if (school) {
    query = query.eq('school', school)
  }

  const { data, error } = await query.order('username').limit(20)
  if (error) throw error
  return data.map(toPerson)
}

// People you might know, best first, each with why.
export async function fetchSuggestions() {
  const { data, error } = await supabase.rpc('friend_suggestions')
  if (error) throw error
  return data.map((row) => ({
    person: toPerson(row),
    mutualFriends: row.mutual_friends,
    sharedEvents: row.shared_events,
    sameSchool: row.same_school,
  }))
}

// Why someone is suggested: "2 friends in common", "Going to 1 of the same
// events", "Also at Northeastern".
export function suggestionReason({
  mutualFriends,
  sharedEvents,
  sameSchool,
  person,
}) {
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
  if (mutualFriends > 0) {
    return `${plural(mutualFriends, 'friend', 'friends')} in common`
  }
  if (sharedEvents > 0) {
    return `Going to ${sharedEvents} of the same events`
  }
  if (sameSchool) return `Also at ${person.school}`
  return ''
}

// Someone's public profile by username, or null if there's no one.
export async function fetchPersonByUsername(username) {
  const { data, error } = await supabase
    .from('profiles')
    .select(PUBLIC_COLUMNS)
    .eq('username', username)
    .maybeSingle()
  if (error) throw error
  return data ? toPerson(data) : null
}

// Someone's upcoming Going and Interested events, if their privacy lets
// you see them: { visible, going, interested }. When it doesn't, the
// database returns none, and `visible` is false.
export async function fetchTheirUpcoming(theirId) {
  const [allowed, rsvps] = await Promise.all([
    supabase.rpc('can_see_rsvps', { owner: theirId }),
    supabase
      .from('rsvps')
      .select(`status, event:events(${EVENT_COLUMNS})`)
      .eq('user_id', theirId),
  ])
  if (allowed.error) throw allowed.error
  if (rsvps.error) throw rsvps.error

  const withStatus = (status) =>
    upcoming(
      rsvps.data
        .filter((row) => row.status === status && row.event)
        .map((row) => toEvent(row.event)),
    )
  return {
    visible: allowed.data === true,
    going: withStatus('going'),
    interested: withStatus('interested'),
  }
}

// Your friends going to an event, among those whose privacy lets you see.
export async function fetchFriendsGoing(eventId, friendIds) {
  if (friendIds.length === 0) return []
  const { data, error } = await supabase
    .from('rsvps')
    .select('user_id')
    .eq('event_id', eventId)
    .eq('status', 'going')
    .in('user_id', friendIds)
  if (error) throw error
  const people = await fetchPeople(data.map((row) => row.user_id))
  return people.sort(byName)
}
