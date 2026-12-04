import { useState } from 'react'
import { Link } from 'react-router'
import NarrowPage from '../components/NarrowPage'
import { Button } from '../components/ui/Button'
import FormError from '../components/ui/FormError'
import TextField from '../components/ui/TextField'
import { sendPasswordReset } from '../lib/auth'
import { emailProblem } from '../lib/validate'

// /reset-password: "Forgot your password?" from Log in. Emails a link to
// /new-password.
export default function ResetPassword() {
  const [email, setEmail] = useState('')
  const [problem, setProblem] = useState(null)
  const [formError, setFormError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [sentTo, setSentTo] = useState(null)

  async function handleSubmit(event) {
    event.preventDefault()
    const found = emailProblem(email)
    setProblem(found)
    if (found) return

    setBusy(true)
    setFormError(null)
    try {
      await sendPasswordReset(email)
      setSentTo(email.trim())
    } catch (error) {
      setFormError(error.message)
    } finally {
      setBusy(false)
    }
  }

  if (sentTo) {
    return (
      <NarrowPage title="Check your email">
        <div className="grid gap-4 text-lg">
          <p role="status">
            If there’s an Espial account for{' '}
            <span className="font-bold">{sentTo}</span>, we’ve sent it a link
            to choose a new password.
          </p>
          <p className="text-[17px]">
            Open it in this browser. It works once, for an hour. Nothing there?
            Check spam, or{' '}
            <button
              type="button"
              onClick={() => setSentTo(null)}
              className="font-bold underline underline-offset-4"
            >
              try again
            </button>
            .
          </p>
        </div>
      </NarrowPage>
    )
  }

  return (
    <NarrowPage
      title="Forgot your password?"
      intro="Enter your account’s email and we’ll send a link to choose a new one."
    >
      <form onSubmit={handleSubmit} noValidate className="grid gap-5">
        <FormError>{formError}</FormError>
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={problem}
        />
        <Button type="submit" disabled={busy} className="justify-self-start">
          {busy ? 'Sending…' : 'Send the link'}
        </Button>
      </form>
      <p className="mt-8">
        Remembered it?{' '}
        <Link to="/login" className="font-bold underline underline-offset-4">
          Log in
        </Link>
      </p>
    </NarrowPage>
  )
}
