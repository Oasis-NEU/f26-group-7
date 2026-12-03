import { NavLink } from 'react-router'
import { formatTime, isSameDay, shortDate } from '../../lib/dates'
import { chatName, preview } from '../../lib/messages'
import { useAuth } from '../../lib/useAuth'
import { useInbox } from '../../lib/useMessages'
import Avatar from '../ui/Avatar'

// "3:40 PM" today, "Dec 2" before that.
function when(date) {
  if (!date) return ''
  return isSameDay(date, new Date()) ? formatTime(date) : shortDate(date)
}

// Your chats, newest first, with unread counts. `activeId` is the open one.
export default function Inbox({ activeId }) {
  const { user } = useAuth()
  const inbox = useInbox()

  if (inbox.isPending) return <p className="py-4">Loading your chats…</p>
  if (inbox.isError) {
    return <p className="py-4">Your chats didn’t load. Try refreshing.</p>
  }
  if (inbox.data.length === 0) {
    return (
      <p className="py-4 text-[15px]">
        No chats yet. Start one with a friend, or share an event from its page.
      </p>
    )
  }

  return (
    <ul aria-label="Your chats">
      {inbox.data.map((chat) => {
        const name = chatName(chat)
        const face = chat.kind === 'group' ? null : chat.others[0]
        return (
          <li key={chat.id}>
            <NavLink
              to={`/messages/${chat.id}`}
              aria-current={chat.id === activeId ? 'page' : undefined}
              className={`flex items-start gap-3 border-t border-rule-light px-2 py-3 ${
                chat.id === activeId
                  ? 'bg-ink text-on-ink'
                  : 'hover:bg-rule-light'
              }`}
            >
              <Avatar name={name} src={face?.avatarUrl} size="sm" />
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="flex items-baseline justify-between gap-2">
                  <span
                    className={`truncate ${chat.unread ? 'font-extrabold' : 'font-bold'}`}
                  >
                    {name}
                  </span>
                  <span className="shrink-0 text-xs">
                    {when(chat.lastMessageAt)}
                  </span>
                </span>
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm">
                    {preview(chat, user?.id)}
                  </span>
                  {chat.unread > 0 && (
                    <span
                      className="shrink-0 bg-alert px-1.5 text-xs font-bold text-coal"
                      aria-label={`${chat.unread} unread`}
                    >
                      {chat.unread}
                    </span>
                  )}
                </span>
              </span>
            </NavLink>
          </li>
        )
      })}
    </ul>
  )
}
