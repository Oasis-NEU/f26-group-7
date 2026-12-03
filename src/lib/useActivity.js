import { useQuery } from '@tanstack/react-query'
import { fetchFriendsActivity } from './activity'
import { useMyCircle } from './useFriends'

// What your friends are up to (see activity.js). Logged out or with no
// friends, nothing.
export function useFriendsActivity() {
  const circle = useMyCircle()
  const friendIds = circle.data?.friends.map((friend) => friend.id) ?? []
  return useQuery({
    queryKey: ['friends', 'activity', friendIds.join(',')],
    queryFn: () => fetchFriendsActivity(friendIds),
    enabled: friendIds.length > 0,
  })
}
