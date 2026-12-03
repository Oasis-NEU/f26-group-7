import { useState } from 'react'
import { useCreatePoll } from '../../lib/useMessages'
import { Button } from '../ui/Button'
import FormError from '../ui/FormError'
import Modal from '../ui/Modal'
import TextField from '../ui/TextField'
import { errorText } from '../../lib/errors'

const MAX_OPTIONS = 6

function PollForm({ chatId, onDone }) {
  const create = useCreatePoll(chatId)
  const [question, setQuestion] = useState('')
  const [options, setOptions] = useState(['', ''])
  const filled = options.filter((option) => option.trim()).length

  function change(index, value) {
    setOptions((now) => now.map((option, i) => (i === index ? value : option)))
  }

  function submit(event) {
    event.preventDefault()
    create.mutate({ question, options }, { onSuccess: onDone })
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField
        label="Question"
        placeholder="Where should we meet?"
        maxLength={200}
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        required
      />
      {options.map((option, index) => (
        <TextField
          key={index}
          label={`Option ${index + 1}`}
          maxLength={80}
          value={option}
          onChange={(e) => change(index, e.target.value)}
        />
      ))}
      {options.length < MAX_OPTIONS && (
        <Button
          variant="outline"
          className="justify-self-start px-3 py-1.5 text-sm"
          onClick={() => setOptions((now) => [...now, ''])}
        >
          Add an option
        </Button>
      )}
      <FormError>
        {errorText(create.error, 'The poll wasn’t added. Try again.')}
      </FormError>
      <Button
        type="submit"
        disabled={!question.trim() || filled < 2 || create.isPending}
      >
        Add poll
      </Button>
    </form>
  )
}

// "Poll" beside the message box in group and plan chats.
export default function NewPoll({ chatId }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Poll
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="New poll">
        {open && <PollForm chatId={chatId} onDone={() => setOpen(false)} />}
      </Modal>
    </>
  )
}
