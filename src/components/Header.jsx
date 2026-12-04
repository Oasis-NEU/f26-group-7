import { Link, NavLink } from 'react-router'
import { initials } from '../lib/names'
import { useAuth } from '../lib/useAuth'
import { useUnreadTotal } from '../lib/useMessages'
import { useUnreadNotifications } from '../lib/useNotifications'
import { useUnreadInTitle } from '../lib/pageTitle'
import { BellIcon } from './Icons'
import Logo from './Logo'
import Avatar from './ui/Avatar'

const PUBLIC_LINKS = [
  { to: '/', label: 'Feed' },
  { to: '/explore', label: 'Explore' },
]

const ACCOUNT_LINKS = [
  { to: '/messages', label: 'Messages' },
  { to: '/friends', label: 'Friends' },
  { to: '/events/new', label: 'Post an event' },
]

function underlineWhenActive({ isActive }) {
  return isActive ? 'underline decoration-2 underline-offset-8' : ''
}

// How many unread messages, next to Messages. Nothing when there are none.
function UnreadBadge() {
  const unread = useUnreadTotal()
  const count = unread.data ?? 0
  if (count === 0) return null
  return (
    <span
      aria-label={`${count} unread`}
      className="ml-1.5 inline-block bg-alert px-1.5 text-xs font-bold text-coal no-underline"
    >
      {count > 99 ? '99+' : count}
    </span>
  )
}

// Logged in: your pages, the bell and your avatar. Logged out: log in and
// sign up. While it's still checking, the account side stays empty, so it
// doesn't flash "Log in" at someone who is logged in.
function AccountArea() {
  const { loading, user, profile } = useAuth()
  const unread = useUnreadNotifications().data ?? 0
  const unreadMessages = useUnreadTotal().data ?? 0
  // "(3) Explore · Espial" in the tab, so it shows from another tab too.
  useUnreadInTitle(user ? unread + unreadMessages : 0)

  if (loading) return null

  if (!user) {
    return (
      <div className="flex items-center gap-4 text-[15px] font-semibold">
        <Link to="/login">Log in</Link>
        <Link
          to="/signup"
          className="border-2 border-ink bg-ink px-3 py-1.5 font-bold text-on-ink"
        >
          Sign up
        </Link>
      </div>
    )
  }

  const name = profile?.displayName || profile?.username || 'You'
  // Without a photo the link shows initials, and its name starts with
  // them ("AR, your profile"), so someone using voice control can say what
  // they see.
  const profileLabel = profile?.avatarUrl
    ? 'Your profile'
    : `${initials(name) || '?'}, your profile`
  return (
    <div className="flex items-center gap-2">
      <NavLink
        to="/notifications"
        aria-label={
          unread ? `Notifications, ${unread} unread` : 'Notifications'
        }
        title="Notifications"
        className={({ isActive }) =>
          `grid size-9 place-items-center ${isActive ? 'bg-ink text-on-ink' : ''}`
        }
      >
        <span className="relative">
          <BellIcon className="size-5" />
          {unread > 0 && (
            <span
              aria-hidden="true"
              className="absolute -top-2 -right-2.5 min-w-4 bg-alert px-1 text-center text-[11px] leading-4 font-bold text-coal"
            >
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </span>
      </NavLink>
      <Link to="/profile" aria-label={profileLabel} title="Your profile">
        <Avatar name={name} src={profile?.avatarUrl} size="sm" />
      </Link>
    </div>
  )
}

// Only admins see Admin (and only they can use it: the database refuses
// everyone else).
const ADMIN_LINK = { to: '/admin', label: 'Admin' }

export default function Header() {
  const { user, profile } = useAuth()
  const links = user ? [...PUBLIC_LINKS, ...ACCOUNT_LINKS] : PUBLIC_LINKS
  if (profile?.role === 'admin') links.push(ADMIN_LINK)

  return (
    <header className="mx-auto max-w-content px-4 md:px-10">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 border-b-4 border-ink pt-6 pb-3">
        <Logo />

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <nav className="-mx-1 flex max-w-full gap-6 overflow-x-auto px-1 pb-2.5 text-[15px] font-semibold whitespace-nowrap">
            {links.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                // Without `end`, "/" would count as active on every page.
                end={link.to === '/'}
                className={underlineWhenActive}
              >
                {link.label}
                {link.to === '/messages' && <UnreadBadge />}
              </NavLink>
            ))}
          </nav>
          <AccountArea />
        </div>
      </div>
    </header>
  )
}
