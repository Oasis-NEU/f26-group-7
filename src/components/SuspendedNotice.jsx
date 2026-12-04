import { Link } from 'react-router'
import { useAuth } from '../lib/useAuth'

// Under the header, only for someone an admin suspended (migration 0019),
// so they know why posting, messaging and requests are refused.
export default function SuspendedNotice() {
  const { profile } = useAuth()
  if (!profile?.bannedAt) return null
  return (
    <div role="status" className="border-b-2 border-ink bg-alert text-coal">
      <p className="mx-auto max-w-content px-4 py-3 text-[15px] font-bold md:px-10">
        Your account is suspended after a report. You can still look around,
        but can’t post events, send messages or friend requests, or change your
        profile. You can delete your account in{' '}
        <Link to="/settings" className="underline">
          Settings
        </Link>
        .
      </p>
    </div>
  )
}
