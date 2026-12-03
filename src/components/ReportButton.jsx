import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { MAX_DETAILS, REPORT_REASONS, sendReport } from '../lib/reports'
import { useAuth } from '../lib/useAuth'
import { Button } from './ui/Button'
import FormError from './ui/FormError'
import Modal from './ui/Modal'
import Select from './ui/Select'
import TextField from './ui/TextField'
import { errorText } from '../lib/errors'

const CHOOSE = { value: '', label: 'Choose a reason' }

// The form, mounted only while open, so it starts empty each time.
function ReportForm({ kind, targetId, onClose }) {
  const { user } = useAuth()
  const [reason, setReason] = useState('')
  const [details, setDetails] = useState('')
  const [problem, setProblem] = useState(null)
  const send = useMutation({
    mutationFn: () => sendReport({ kind, targetId, reason, details }, user.id),
  })

  if (send.isSuccess) {
    return (
      <div className="grid justify-items-start gap-4">
        <p className="text-lg" role="status">
          Thanks, we’ll take a look.
        </p>
        <Button onClick={onClose}>Done</Button>
      </div>
    )
  }

  function submit(event) {
    event.preventDefault()
    if (!reason) {
      setProblem('Choose a reason.')
      return
    }
    setProblem(null)
    send.mutate()
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <p className="text-[15px]">
        Only the Espial team sees reports. Whoever you report isn’t told.
      </p>
      <Select
        label="Why?"
        options={[CHOOSE, ...REPORT_REASONS]}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        error={problem}
      />
      <TextField
        label="Anything else? (optional)"
        multiline
        maxLength={MAX_DETAILS}
        hint={`${details.length} of ${MAX_DETAILS} characters.`}
        value={details}
        onChange={(event) => setDetails(event.target.value)}
      />
      <FormError>
        {errorText(send.error, 'The report didn’t send. Try again.')}
      </FormError>
      <Button
        type="submit"
        disabled={send.isPending}
        className="justify-self-start"
      >
        {send.isPending ? 'Sending…' : 'Send report'}
      </Button>
    </form>
  )
}

// A small "Report" link that opens a form to report an event, a person or
// a message. `kind` is 'event', 'person' or 'message'; `what` names it in
// the title ("this event"). Logged out, nothing shows.
export default function ReportButton({ kind, targetId, what, className = '' }) {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  if (!user) return null

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        // Says what's being reported ("Report this message"), so a screen
        // reader can tell one message's Report from the next.
        aria-label={`Report ${what}`}
        className={`text-sm text-muted underline underline-offset-2 hover:text-ink ${className}`}
      >
        Report
      </button>
      {open && (
        <Modal open onClose={() => setOpen(false)} title={`Report ${what}`}>
          <ReportForm
            kind={kind}
            targetId={targetId}
            onClose={() => setOpen(false)}
          />
        </Modal>
      )}
    </>
  )
}
