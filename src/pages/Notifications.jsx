import { useEffect } from 'react'
import { Link } from 'react-router'
import { formatTime, isSameDay, shortDate } from '../lib/dates'
import { describe } from '../lib/notifications'
import { useMarkAllRead, useNotifications } from '../lib/useNotifications'
import { BellIcon } from '../components/Icons'
import Avatar from '../components/ui/Avatar'
import EmptyState from '../components/ui/EmptyState'
import NarrowPage from '../components/NarrowPage'

function when(date) {
  return isSameDay(date, new Date()) ? formatTime(date) : shortDate(date)
}

// Your notifications, newest first. Opening the page marks them read; the
// new ones stay highlighted until you leave.
export default function Notifications() {
  const notifications = useNotifications()
  const markAll = useMarkAllRead()
  const unread = notifications.data?.filter((n) => !n.read).length ?? 0
  const { mutate } = markAll

  useEffect(() => {
    if (unread > 0) mutate()
  }, [unread, mutate])

  let body
  if (notifications.isPending) body = <p>Loading…</p>
  else if (notifications.isError) {
    body = <p>Your notifications didn’t load. Try refreshing.</p>
  } else if (notifications.data.length === 0) {
    body = (
      <EmptyState
        title="Nothing yet"
        message="Friend requests, invites, reminders and changes to events you’re into will show up here."
      />
    )
  } else {
    body = (
      <ul aria-label="Your notifications">
        {notifications.data.map((notification) => {
          const { text, to } = describe(notification)
          const face = notification.actor
          return (
            <li key={notification.id}>
              <Link
                to={to}
                className={`flex items-start gap-3 border-t border-rule-light px-2 py-3 hover:bg-rule-light ${
                  notification.read ? '' : 'font-bold'
                }`}
              >
                {face ? (
                  <Avatar
                    name={face.displayName || face.username}
                    src={face.avatarUrl}
                    size="sm"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="grid size-8 shrink-0 place-items-center border-2 border-ink"
                  >
                    <BellIcon className="size-4" />
                  </span>
                )}
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  {!notification.read && <span className="sr-only">New: </span>}
                  {text}
                </span>
                <span className="shrink-0 text-xs font-normal text-muted">
                  {when(notification.createdAt)}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <NarrowPage title="Notifications">
      <p className="mb-6 text-[15px]">
        Choose which ones you get in{' '}
        <Link to="/settings" className="font-bold underline">
          Settings
        </Link>
        .
      </p>
      {body}
    </NarrowPage>
  )
}
