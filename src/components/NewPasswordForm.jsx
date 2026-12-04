import { useState } from 'react'
import { setNewPassword } from '../lib/auth'
import { passwordProblem } from '../lib/validate'
import { Button } from './ui/Button'
import FormError from './ui/FormError'
import TextField from './ui/TextField'

// A new password, typed twice. Used after "Forgot your password?" and in
// Settings. `onDone` runs once it's saved.
export default function NewPasswordForm({ onDone, submitLabel = 'Save password' }) {
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [problems, setProblems] = useState({})
  const [formError, setFormError] = useState(null)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    const found = {
      password: passwordProblem(password),
      again: again === password ? null : 'The two passwords don’t match.',
    }
    setProblems(found)
    if (Object.values(found).some(Boolean)) return

    setBusy(true)
    setFormError(null)
    try {
      await setNewPassword(password)
      setPassword('')
      setAgain('')
      onDone()
    } catch (error) {
      setFormError(error.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="grid gap-5">
      <FormError>{formError}</FormError>
      <TextField
        label="New password"
        type="password"
        autoComplete="new-password"
        hint="At least 8 characters."
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        error={problems.password}
      />
      <TextField
        label="New password again"
        type="password"
        autoComplete="new-password"
        value={again}
        onChange={(event) => setAgain(event.target.value)}
        error={problems.again}
      />
      <Button type="submit" disabled={busy} className="justify-self-start">
        {busy ? 'Saving…' : submitLabel}
      </Button>
    </form>
  )
}
