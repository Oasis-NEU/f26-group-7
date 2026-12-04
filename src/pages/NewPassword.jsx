import { useState } from 'react'
import { Link } from 'react-router'
import NarrowPage from '../components/NarrowPage'
import NewPasswordForm from '../components/NewPasswordForm'
import { ButtonLink } from '../components/ui/Button'
import { useAuth } from '../lib/useAuth'

// /new-password: where the "Forgot your password?" email's link lands.
// Supabase reads the link and logs you in, then you choose a new password.
export default function NewPassword() {
  const { loading, user } = useAuth()
  const [done, setDone] = useState(false)

  if (loading) return null

  if (done) {
    return (
      <NarrowPage title="Password changed">
        <p role="status" className="text-lg">
          You’re logged in with your new password.
        </p>
        <ButtonLink to="/" className="mt-6">
          Back to events
        </ButtonLink>
      </NarrowPage>
    )
  }

  if (!user) {
    return (
      <NarrowPage title="That link didn’t work">
        <p className="text-lg">
          It may have expired (links last an hour), been used already, or been
          opened in a different browser from the one that asked for it.
        </p>
        <ButtonLink to="/reset-password" className="mt-6">
          Send a new link
        </ButtonLink>
        <p className="mt-8">
          <Link to="/login" className="font-bold underline underline-offset-4">
            Log in
          </Link>
        </p>
      </NarrowPage>
    )
  }

  return (
    <NarrowPage title="Choose a new password">
      <NewPasswordForm onDone={() => setDone(true)} />
    </NarrowPage>
  )
}
