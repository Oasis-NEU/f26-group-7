import { useState } from 'react'
import { Link } from 'react-router'
import { chatName } from '../lib/messages'
import { useAuth } from '../lib/useAuth'
import { useMyCircle } from '../lib/useFriends'
import { useInbox, useSend, useStartDirect } from '../lib/useMessages'
import Avatar from './ui/Avatar'
import { Button } from './ui/Button'
import FormError from './ui/FormError'
import Modal from './ui/Modal'
import TextField from './ui/TextField'

const nameOf = (person) => person.displayName || person.username

function Pick({ label, src, onClick, disabled }) {
  return (
    <li>
      <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        className="flex w-full items-center gap-3 px-2 py-2 text-left font-bold hover:bg-rule-light"
      >
        <Avatar name={label} src={src} size="sm" />
        {label}
      </button>
    </li>
  )
}

// Inside the dialog: your chats, then friends you don't have a one-to-one
// with yet. Picking one sends the event there, with the note if any.
function Chooser({ event }) {
  const inbox = useInbox()
  const circle = useMyCircle()
  const send = useSend(null)
  const start = useStartDirect()
  const [note, setNote] = useState('')
  const [sent, setSent] = useState(null) // { chatId, name }

  // One-to-one chats only take messages between friends.
  const friendIds = new Set((circle.data?.friends ?? []).map((f) => f.id))
  const chats = (inbox.data ?? []).filter(
    (chat) => chat.kind === 'group' || friendIds.has(chat.others[0]?.id),
  )
  const directWith = new Set(
    chats.filter((c) => c.kind === 'direct').map((c) => c.others[0]?.id),
  )
  const friends = (circle.data?.friends ?? []).filter(
    (friend) => !directWith.has(friend.id),
  )
  const busy = send.isPending || start.isPending

  async function shareTo(chatId, name) {
    try {
      await send.mutateAsync({
        toChatId: chatId,
        body: note.trim() || `Shared “${event.title}”`,
        eventId: event.id,
      })
      setSent({ chatId, name })
    } catch {
      // Shown below.
    }
  }

  async function shareWithFriend(friend) {
    try {
      const chatId = await start.mutateAsync(friend.id)
      await shareTo(chatId, nameOf(friend))
    } catch {
      // Shown below.
    }
  }

  if (sent) {
    return (
      <div className="grid justify-items-start gap-3">
        <p className="text-lg">Sent to {sent.name}.</p>
        <Link to={`/messages/${sent.chatId}`} className="font-bold underline">
          Open the chat
        </Link>
      </div>
    )
  }
  if (inbox.isPending || circle.isPending) return <p>Loading your chats…</p>
  if (inbox.isError || circle.isError) {
    return <p>Your chats didn’t load. Try again.</p>
  }
  if (chats.length === 0 && friends.length === 0) {
    return (
      <p>
        You can share events with friends.{' '}
        <Link to="/friends" className="font-bold underline">
          Find some
        </Link>
        .
      </p>
    )
  }

  return (
    <div className="grid gap-4">
      <TextField
        label="Add a note (optional)"
        value={note}
        maxLength={500}
        onChange={(e) => setNote(e.target.value)}
      />
      {chats.length > 0 && (
        <div>
          <h3 className="mb-1 text-sm font-bold">Your chats</h3>
          <ul>
            {chats.map((chat) => (
              <Pick
                key={chat.id}
                label={chatName(chat)}
                src={chat.kind === 'direct' ? chat.others[0]?.avatarUrl : null}
                disabled={busy}
                onClick={() => shareTo(chat.id, chatName(chat))}
              />
            ))}
          </ul>
        </div>
      )}
      {friends.length > 0 && (
        <div>
          <h3 className="mb-1 text-sm font-bold">Friends</h3>
          <ul>
            {friends.map((friend) => (
              <Pick
                key={friend.id}
                label={nameOf(friend)}
                src={friend.avatarUrl}
                disabled={busy}
                onClick={() => shareWithFriend(friend)}
              />
            ))}
          </ul>
        </div>
      )}
      <FormError>
        {(send.error || start.error) && 'That didn’t send. Try again.'}
      </FormError>
    </div>
  )
}

// "Share in a chat" on an event's page, for logged-in people.
export default function ShareInChat({ event }) {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  if (!user) return null

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Share in a chat
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Share in a chat">
        {open && <Chooser event={event} />}
      </Modal>
    </>
  )
}
