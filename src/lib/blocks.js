import { fetchPeople } from './friends'
import { supabase } from './supabase'

// Blocking (migration 0015). Blocking someone ends any friendship or
// request between you, stops requests and one-to-one messages either way,
// hides your RSVPs from them, and hides each of you from the other's
// search and suggestions. They aren't told, and only you see your blocks.

const byName = (a, b) =>
  (a.displayName || a.username).localeCompare(b.displayName || b.username)

// The people you've blocked, by name.
export async function fetchMyBlocks() {
  const { data, error } = await supabase.from('blocks').select('blocked_id')
  if (error) throw error
  const people = await fetchPeople(data.map((row) => row.blocked_id))
  return people.sort(byName)
}

export async function blockPerson(myId, theirId) {
  const { error } = await supabase
    .from('blocks')
    .insert({ blocker_id: myId, blocked_id: theirId })
  // Already blocked (the "one block per pair" rule): nothing to do.
  if (error && error.code !== '23505') throw error
}

export async function unblockPerson(myId, theirId) {
  const { error } = await supabase
    .from('blocks')
    .delete()
    .eq('blocker_id', myId)
    .eq('blocked_id', theirId)
  if (error) throw error
}
