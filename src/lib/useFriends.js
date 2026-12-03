import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  acceptRequest,
  connection,
  fetchFriendsGoing,
  fetchMyCircle,
  fetchPersonByUsername,
  fetchSuggestions,
  fetchTheirUpcoming,
  removeFriendship,
  searchPeople,
  sendRequest,
} from './friends'
import { useAuth } from './useAuth'

// Everything that depends on who your friends are reloads after a change.
const FRIENDS = ['friends']

// Your friends and requests: { friendships, friends, received, sent }.
export function useMyCircle() {
  const { user } = useAuth()
  return useQuery({
    queryKey: [...FRIENDS, 'circle', user?.id],
    queryFn: () => fetchMyCircle(user.id),
    enabled: Boolean(user),
  })
}

// How you're linked to one person: 'friends', 'sent', 'received', 'none',
// or null while loading (or when logged out).
export function useConnection(theirId) {
  const { user } = useAuth()
  const circle = useMyCircle()
  if (!user || !circle.data) return null
  return connection(circle.data.friendships, user.id, theirId)
}

// Send, accept, and remove (decline, cancel or unfriend), each taking the
// other person's id. `error` is the last thing that went wrong.
export function useFriendActions() {
  const { user } = useAuth()
  const queryClient = useQueryClient()

  const mutation = useMutation({
    mutationFn: ({ action, theirId }) => action(user.id, theirId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: FRIENDS }),
  })

  const run = (action) => (theirId) => mutation.mutate({ action, theirId })
  return {
    send: run(sendRequest),
    accept: run(acceptRequest),
    remove: run(removeFriendship),
    busy: mutation.isPending,
    error: mutation.error,
  }
}

export function useSuggestions() {
  const { user } = useAuth()
  return useQuery({
    queryKey: [...FRIENDS, 'suggestions', user?.id],
    queryFn: fetchSuggestions,
    enabled: Boolean(user),
  })
}

// People matching the search box, or at the school picked (see
// searchPeople for how the two work together).
export function usePeopleSearch({ text, school }) {
  const { user } = useAuth()
  return useQuery({
    queryKey: [...FRIENDS, 'search', text, school, user?.id],
    queryFn: () => searchPeople({ text, school }, user.id),
    enabled: Boolean(user),
  })
}

// Someone's public profile by username (null when there's no one).
export function usePerson(username) {
  return useQuery({
    queryKey: ['person', username],
    queryFn: () => fetchPersonByUsername(username),
  })
}

// Someone's upcoming events, when logged in.
export function useTheirUpcoming(theirId) {
  const { user } = useAuth()
  return useQuery({
    queryKey: [...FRIENDS, 'their-events', theirId, user?.id],
    queryFn: () => fetchTheirUpcoming(theirId),
    enabled: Boolean(user && theirId),
  })
}

// Your friends going to an event.
export function useFriendsGoing(eventId) {
  const circle = useMyCircle()
  const friendIds = circle.data?.friends.map((friend) => friend.id) ?? []
  return useQuery({
    queryKey: [...FRIENDS, 'going', String(eventId), friendIds.join(',')],
    queryFn: () => fetchFriendsGoing(eventId, friendIds),
    enabled: friendIds.length > 0,
  })
}
