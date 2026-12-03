import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useMyCircle } from '../../lib/useFriends'
import { useCreateGroup, useStartDirect } from '../../lib/useMessages'
import Avatar from '../ui/Avatar'
import { Button, ButtonLink } from '../ui/Button'
import Checkbox from '../ui/Checkbox'
import FormError from '../ui/FormError'
import Modal from '../ui/Modal'
import TextField from '../ui/TextField'
import { errorText } from '../../lib/errors'

const nameOf = (person) => person.displayName || person.username

function NoFriends() {
  return (
    <div className="grid justify-items-start gap-3">
      <p>You can message your friends. Add some first.</p>
      <ButtonLink to="/friends">Find friends</ButtonLink>
    </div>
  )
}

function NewMessage({ friends, onDone }) {
  const navigate = useNavigate()
  const start = useStartDirect()

  async function open(friend) {
    const chatId = await start.mutateAsync(friend.id)
    onDone()
    navigate(`/messages/${chatId}`)
  }

  if (friends.length === 0) return <NoFriends />
  return (
    <>
      <ul className="grid gap-1">
        {friends.map((friend) => (
          <li key={friend.id}>
            <button
              type="button"
              disabled={start.isPending}
              onClick={() => open(friend).catch(() => {})}
              className="flex w-full items-center gap-3 px-2 py-2 text-left font-bold hover:bg-rule-light"
            >
              <Avatar name={nameOf(friend)} src={friend.avatarUrl} size="sm" />
              {nameOf(friend)}
            </button>
          </li>
        ))}
      </ul>
      <FormError>{errorText(start.error)}</FormError>
    </>
  )
}

function NewGroup({ friends, onDone }) {
  const navigate = useNavigate()
  const create = useCreateGroup()
  const [title, setTitle] = useState('')
  const [picked, setPicked] = useState([])

  function toggle(id) {
    setPicked((now) =>
      now.includes(id) ? now.filter((x) => x !== id) : [...now, id],
    )
  }

  async function submit(event) {
    event.preventDefault()
    try {
      const chatId = await create.mutateAsync({ title, memberIds: picked })
      onDone()
      navigate(`/messages/${chatId}`)
    } catch {
      // Shown below from create.error.
    }
  }

  if (friends.length === 0) return <NoFriends />
  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField
        label="Group name"
        maxLength={60}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        required
      />
      <fieldset className="grid gap-2">
        <legend className="mb-1 font-bold">Friends to add</legend>
        {friends.map((friend) => (
          <Checkbox
            key={friend.id}
            label={nameOf(friend)}
            checked={picked.includes(friend.id)}
            onChange={() => toggle(friend.id)}
          />
        ))}
      </fieldset>
      <FormError>
        {errorText(create.error, 'The group wasn’t made. Try again.')}
      </FormError>
      <Button
        type="submit"
        disabled={!title.trim() || picked.length === 0 || create.isPending}
      >
        Create group
      </Button>
    </form>
  )
}

// While your friends load, or if they don't, say so (not "add some
// first").
function WithFriends({ circle, children }) {
  if (circle.isPending) return <p>Loading your friends…</p>
  if (circle.isError) return <p>Your friends didn’t load. Try again.</p>
  return children(circle.data.friends)
}

// "New message" and "New group" buttons, each opening a dialog.
export default function NewChat() {
  const circle = useMyCircle()
  const [open, setOpen] = useState(null) // 'message', 'group' or null
  const close = () => setOpen(null)

  return (
    <div className="flex flex-wrap gap-2">
      <Button
        className="px-3 py-1.5 text-sm"
        onClick={() => setOpen('message')}
      >
        New message
      </Button>
      <Button
        variant="outline"
        className="px-3 py-1.5 text-sm"
        onClick={() => setOpen('group')}
      >
        New group
      </Button>
      <Modal open={open === 'message'} onClose={close} title="Message a friend">
        {open === 'message' && (
          <WithFriends circle={circle}>
            {(friends) => <NewMessage friends={friends} onDone={close} />}
          </WithFriends>
        )}
      </Modal>
      <Modal open={open === 'group'} onClose={close} title="New group">
        {open === 'group' && (
          <WithFriends circle={circle}>
            {(friends) => <NewGroup friends={friends} onDone={close} />}
          </WithFriends>
        )}
      </Modal>
    </div>
  )
}
