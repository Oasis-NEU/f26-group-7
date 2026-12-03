import { useQuery } from '@tanstack/react-query'
import { fetchFriendRsvps } from './activity'
import { fetchTrending } from './trending'
import { useMyCircle } from './useFriends'

// What's trending this week (see trending.js). Its name starts like the
// Home searches', so it reloads with them when events change.
export function useTrending() {
  return useQuery({
    queryKey: ['events', 'search', 'trending', new Date().toDateString()],
    queryFn: fetchTrending,
  })
}

// Your friends' RSVPs to these events, for the reasons under
// "Recommended for you". Logged out or with no friends, nothing.
export function useFriendRsvps(eventIds) {
  const circle = useMyCircle()
  const friendIds = circle.data?.friends.map((friend) => friend.id) ?? []
  return useQuery({
    queryKey: ['friends', 'rsvps', friendIds.join(','), eventIds.join(',')],
    queryFn: () => fetchFriendRsvps(friendIds, eventIds),
    enabled: friendIds.length > 0 && eventIds.length > 0,
  })
}
