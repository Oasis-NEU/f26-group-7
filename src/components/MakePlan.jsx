import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../lib/useAuth'
import { useMyCircle } from '../lib/useFriends'
import { useCreatePlan } from '../lib/useMessages'
import { Button } from './ui/Button'
import Checkbox from './ui/Checkbox'
import FormError from './ui/FormError'
import Modal from './ui/Modal'
import TextField from './ui/TextField'
import { errorText } from '../lib/errors'

const nameOf = (person) => person.displayName || person.username

function PlanForm({ event }) {
  const navigate = useNavigate()
  const circle = useMyCircle()
  const create = useCreatePlan()
  const [picked, setPicked] = useState([])
  const [note, setNote] = useState('')
  const friends = circle.data?.friends ?? []

  function toggle(id) {
    setPicked((now) =>
      now.includes(id) ? now.filter((x) => x !== id) : [...now, id],
    )
  }

  async function submit(e) {
    e.preventDefault()
    try {
      const chatId = await create.mutateAsync({
        eventId: event.id,
        memberIds: picked,
        note,
      })
      navigate(`/messages/${chatId}`)
    } catch {
      // Shown below.
    }
  }

  if (circle.isPending) return <p>Loading your friends…</p>
  if (circle.isError) return <p>Your friends didn’t load. Try again.</p>
  if (friends.length === 0) {
    return (
      <p>
        Plans are with friends.{' '}
        <Link to="/friends" className="font-bold underline">
          Find some
        </Link>
        .
      </p>
    )
  }
  return (
    <form onSubmit={submit} className="grid gap-4">
      <fieldset className="grid gap-2">
        <legend className="mb-1 font-bold">Who’s invited</legend>
        {friends.map((friend) => (
          <Checkbox
            key={friend.id}
            label={nameOf(friend)}
            checked={picked.includes(friend.id)}
            onChange={() => toggle(friend.id)}
          />
        ))}
      </fieldset>
      <TextField
        label="A note (optional)"
        placeholder="Meet at the stop at quarter to?"
        maxLength={300}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <FormError>
        {errorText(create.error, 'The plan wasn’t made. Try again.')}
      </FormError>
      <Button type="submit" disabled={picked.length === 0 || create.isPending}>
        Make the plan
      </Button>
    </form>
  )
}

// "Make a plan" on an event's page: invite friends to a plan chat.
export default function MakePlan({ event }) {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  if (!user) return null
  return (
    <>
      <Button onClick={() => setOpen(true)}>Make a plan</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Make a plan">
        {open && <PlanForm event={event} />}
      </Modal>
    </>
  )
}
