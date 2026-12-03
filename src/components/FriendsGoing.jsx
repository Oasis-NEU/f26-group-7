import { Link } from 'react-router'
import { useFriendsGoing } from '../lib/useFriends'
import Avatar from './ui/Avatar'

// Your friends going to an event, among those who share their plans with
// you. Nothing shows when there are none (or when logged out).
export default function FriendsGoing({ eventId }) {
  const going = useFriendsGoing(eventId)
  const friends = going.data ?? []
  if (friends.length === 0) return null

  return (
    <section aria-label="Friends going" className="mt-6">
      <p className="font-bold">
        {friends.length} {friends.length === 1 ? 'friend' : 'friends'} going
      </p>
      <ul className="mt-2 flex flex-wrap gap-3">
        {friends.map((friend) => {
          const name = friend.displayName || friend.username
          return (
            <li key={friend.id}>
              <Link
                to={`/u/${friend.username}`}
                className="flex items-center gap-2 text-[15px] hover:underline"
              >
                <Avatar name={name} src={friend.avatarUrl} size="sm" />
                {name}
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
