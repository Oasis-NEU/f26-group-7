import { Link } from 'react-router'
import { activityVerb } from '../lib/activity'
import { timeRange } from '../lib/dates'
import { actualEnd, actualStart, onViewText } from '../lib/schedule'
import { useFriendsActivity } from '../lib/useActivity'
import { useMyCircle } from '../lib/useFriends'
import Avatar from './ui/Avatar'

const nameOf = (person) => person.displayName || person.username

// "Friends' plans" on Home: what your friends are going to or interested
// in lately. Nothing shows without friends or activity (or logged out).
export default function FriendsActivity() {
  const circle = useMyCircle()
  const activity = useFriendsActivity()
  const items = activity.data ?? []
  if (items.length === 0) return null

  const people = new Map(
    (circle.data?.friends ?? []).map((friend) => [friend.id, friend]),
  )

  return (
    <section aria-labelledby="friends-plans" className="pb-10">
      <h2 id="friends-plans" className="text-title font-bold">
        Friends’ plans
      </h2>
      <p className="mt-1 text-[15px]">What your friends are going to lately.</p>
      <ul className="mt-4 grid gap-x-8 sm:grid-cols-2">
        {items.map(({ userId, status, event }) => {
          const friend = people.get(userId)
          if (!friend) return null
          return (
            <li
              key={`${userId}-${event.id}`}
              className="flex items-start gap-3 border-t border-rule-light py-3"
            >
              <Avatar name={nameOf(friend)} src={friend.avatarUrl} size="sm" />
              <p className="min-w-0 text-[15px]">
                <Link
                  to={`/u/${friend.username}`}
                  className="font-bold hover:underline"
                >
                  {nameOf(friend)}
                </Link>{' '}
                {activityVerb(status)}{' '}
                <Link
                  to={`/events/${event.id}`}
                  className="font-bold hover:underline"
                >
                  {event.title}
                </Link>
                <span className="block text-sm text-muted">
                  {event.onView
                    ? onViewText(event)
                    : timeRange(actualStart(event), actualEnd(event))}
                </span>
              </p>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
