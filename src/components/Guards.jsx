import { useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from '../lib/useAuth'
import { Button } from './ui/Button'

// Logged in, but the profile didn't load (often the network): say so and
// offer to try again, rather than treating it as a brand-new account.
function ProfileDidntLoad() {
  const { refreshProfile } = useAuth()
  const [busy, setBusy] = useState(false)
  return (
    <main className="mx-auto max-w-content px-4 py-16 md:px-10">
      <div className="grid max-w-lg gap-5">
        <h1 className="text-display font-extrabold text-balance">
          We couldn’t load your profile
        </h1>
        <p className="text-lg">
          Check your connection, then try again.
        </p>
        <Button
          busy={busy}
          className="justify-self-start"
          onClick={async () => {
            setBusy(true)
            await refreshProfile()
            setBusy(false)
          }}
        >
          {busy ? 'Trying…' : 'Try again'}
        </Button>
      </div>
    </main>
  )
}

// Pages that need an account. Logged out: go to Login, which sends you
// back here afterward. Use as a layout route: <Route element={<RequireAuth />}>
export function RequireAuth() {
  const { loading, user } = useAuth()
  const location = useLocation()

  if (loading) return null
  if (!user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    )
  }
  return <Outlet />
}

// Logged in but not set up yet: finish onboarding first.
export function RequireOnboarded() {
  const { loading, user, profile, profileFailed } = useAuth()

  if (loading) return null
  if (user && profileFailed && !profile) return <ProfileDidntLoad />
  if (user && !profile?.onboardedAt) {
    return <Navigate to="/onboarding" replace />
  }
  return <Outlet />
}

// Login and Signup: already logged in, so carry on to where you were going.
export function RequireLoggedOut() {
  const { loading, user } = useAuth()
  const location = useLocation()

  if (loading) return null
  if (user) return <Navigate to={location.state?.from ?? '/'} replace />
  return <Outlet />
}
