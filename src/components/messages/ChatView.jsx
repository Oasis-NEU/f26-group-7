import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { dayKey, dayLabel, formatTime, shortDate } from '../../lib/dates'
import { MAX_MESSAGE, messagesByDay } from '../../lib/messages'
import { useAuth } from '../../lib/useAuth'
import { useConnection, useMyCircle } from '../../lib/useFriends'
import {
  useAddToGroup,
  useChat,
  useChatPolls,
  useLeaveGroup,
  useMarkRead,
  useMessages,
  useSend,
} from '../../lib/useMessages'
import Avatar from '../ui/Avatar'
import { Button } from '../ui/Button'
import FormError from '../ui/FormError'
import Modal from '../ui/Modal'
import ReportButton from '../ReportButton'
import EventCard from './EventCard'
import NewPoll from './NewPoll'
import PlanHeader from './PlanHeader'
import PollCard from './PollCard'
import { errorText } from '../../lib/errors'

const nameOf = (person) => person.displayName || person.username

function Message({ message, sender, mine, showName, poll, people }) {
  return (
    <li className={`flex gap-2 ${mine ? 'justify-end' : ''}`}>
      {!mine && (
        <Avatar
          name={sender ? nameOf(sender) : '?'}
          src={sender?.avatarUrl}
          size="sm"
        />
      )}
      {/* At most 80% of the chat's width, so long messages wrap. min-w-0
          lets it shrink below its longest word; that word then breaks. */}
      <div
        className={`flex max-w-[80%] min-w-0 flex-col ${mine ? 'items-end' : 'items-start'}`}
      >
        {showName && !mine && (
          <span className="text-xs font-bold">
            {sender ? nameOf(sender) : 'Someone who left'}
          </span>
        )}
        <div
          className={`max-w-full min-w-0 border-2 border-ink px-3 py-2 ${mine ? 'bg-ink text-on-ink' : ''}`}
        >
          {poll ? (
            <PollCard poll={poll} people={people} />
          ) : (
            // Keeps line breaks, and breaks a long link or word anywhere.
            <p className="[overflow-wrap:anywhere] whitespace-pre-wrap">
              {message.body}
            </p>
          )}
          {message.eventId !== null && <EventCard event={message.event} />}
        </div>
        <div className="mt-0.5 flex gap-3 text-xs text-muted">
          {formatTime(message.createdAt)}
          {!mine && !poll && (
            <ReportButton
              kind="message"
              targetId={message.id}
              what="this message"
              className="text-xs!"
            />
          )}
        </div>
      </div>
    </li>
  )
}

// The box to write in. `extra` goes beside Send (the Poll button).
function Composer({ chatId, extra }) {
  const send = useSend(chatId)
  const [body, setBody] = useState('')
  const form = useRef(null)

  function submit(event) {
    event.preventDefault()
    if (!body.trim() || send.isPending) return
    send.mutate({ body }, { onSuccess: () => setBody('') })
  }

  return (
    <form ref={form} onSubmit={submit} className="mt-4 grid gap-2">
      <label className="sr-only" htmlFor="message-body">
        Message
      </label>
      <div className="flex items-end gap-2">
        <textarea
          id="message-body"
          rows={2}
          maxLength={MAX_MESSAGE}
          value={body}
          placeholder="Write a message"
          onChange={(event) => setBody(event.target.value)}
          onKeyDown={(event) => {
            // Enter sends; Shift+Enter starts a new line.
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              form.current.requestSubmit()
            }
          }}
          className="min-h-12 min-w-0 flex-1 resize-y border-2 border-ink bg-transparent px-3 py-2"
        />
        {extra}
        <Button type="submit" disabled={!body.trim() || send.isPending}>
          Send
        </Button>
      </div>
      <FormError>
        {errorText(send.error, 'That didn’t send. Try again.')}
      </FormError>
    </form>
  )
}

// Add one of your friends who isn't in the group yet.
function AddPeople({ chat, onDone }) {
  const circle = useMyCircle()
  const add = useAddToGroup(chat.id)
  const inChat = new Set(chat.members.map((person) => person.id))
  const choices = (circle.data?.friends ?? []).filter((f) => !inChat.has(f.id))

  if (choices.length === 0) {
    return <p>All your friends are already here.</p>
  }
  return (
    <>
      <ul className="grid gap-1">
        {choices.map((friend) => (
          <li key={friend.id}>
            <button
              type="button"
              disabled={add.isPending}
              onClick={() => add.mutate(friend.id, { onSuccess: onDone })}
              className="flex w-full items-center gap-3 px-2 py-2 text-left font-bold hover:bg-rule-light"
            >
              <Avatar name={nameOf(friend)} src={friend.avatarUrl} size="sm" />
              Add {nameOf(friend)}
            </button>
          </li>
        ))}
      </ul>
      <FormError>{errorText(add.error)}</FormError>
    </>
  )
}

function GroupActions({ chat }) {
  const what = chat.kind === 'plan' ? 'plan' : 'group'
  const navigate = useNavigate()
  const leave = useLeaveGroup(chat.id)
  const [open, setOpen] = useState(null) // 'add', 'leave' or null
  const close = () => setOpen(null)

  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="outline"
        className="px-3 py-1.5 text-sm"
        onClick={() => setOpen('add')}
      >
        Add people
      </Button>
      <Button
        variant="outline"
        className="px-3 py-1.5 text-sm"
        onClick={() => setOpen('leave')}
      >
        Leave {what}
      </Button>
      <Modal open={open === 'add'} onClose={close} title="Add people">
        {open === 'add' && <AddPeople chat={chat} onDone={close} />}
      </Modal>
      <Modal
        open={open === 'leave'}
        onClose={close}
        title={`Leave this ${what}?`}
      >
        <p>
          You’ll stop getting its messages. A friend in it can add you back.
        </p>
        <div className="mt-5 flex gap-2">
          <Button
            disabled={leave.isPending}
            onClick={() =>
              leave.mutate(undefined, {
                onSuccess: () => navigate('/messages'),
              })
            }
          >
            Leave {what}
          </Button>
          <Button variant="outline" onClick={close}>
            Stay
          </Button>
        </div>
      </Modal>
    </div>
  )
}

// The box to write in, or, in a one-to-one chat with someone who isn't your
// friend any more, why there isn't one (the database won't take the
// message either).
function Reply({ chatId, kind, other }) {
  const extra = kind !== 'direct' ? <NewPoll chatId={chatId} /> : null
  const link = useConnection(other?.id)
  if (kind === 'direct' && other && link !== null && link !== 'friends') {
    return (
      <p className="mt-4 border-2 border-dashed border-rule-light px-4 py-3 text-[15px]">
        You and {nameOf(other)} aren’t friends any more, so you can’t send
        messages here.
      </p>
    )
  }
  return <Composer chatId={chatId} extra={extra} />
}

// One chat: who's in it, its messages by day, and a box to write in. New
// messages appear as they arrive, and the chat is marked read while open.
export default function ChatView({ chatId }) {
  const { user } = useAuth()
  const chat = useChat(chatId)
  const messages = useMessages(chatId)
  const polls = useChatPolls(chatId)
  const end = useRef(null)
  // The newest message: undefined while loading, null when there are none.
  const newest = messages.data ? (messages.data.at(-1) ?? null) : undefined
  const latest = newest?.id
  useMarkRead(chat.data ? chatId : null, newest)

  // Keep the newest message in view.
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' })
  }, [latest])

  if (chat.isPending) return <p>Loading the chat…</p>
  if (chat.isError) return <p>This chat didn’t load. Try refreshing.</p>
  if (!chat.data) {
    return (
      <div className="grid justify-items-start gap-3">
        <h2 className="text-title font-bold">This chat isn’t available</h2>
        <p>It may not exist, or you’re not in it.</p>
        <Link to="/messages" className="font-bold underline">
          Back to your chats
        </Link>
      </div>
    )
  }

  const { kind, title, members } = chat.data
  const others = members.filter((person) => person.id !== user.id)
  const shared = kind !== 'direct' // a group or a plan
  const name = shared ? title : others[0] ? nameOf(others[0]) : 'Just you'
  const byId = new Map(members.map((person) => [person.id, person]))

  return (
    <section aria-label={`Chat: ${name}`} className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b-2 border-ink pb-3">
        <div className="min-w-0">
          <Link
            to="/messages"
            className="text-sm font-bold underline lg:hidden"
          >
            ← All chats
          </Link>
          <h2 className="text-title font-extrabold">
            {kind === 'direct' && others[0] ? (
              <Link to={`/u/${others[0].username}`} className="hover:underline">
                {name}
              </Link>
            ) : (
              name
            )}
          </h2>
          {shared && (
            <p className="text-sm">
              You, {others.map(nameOf).join(', ') || 'and nobody else yet'}
            </p>
          )}
        </div>
        {shared && <GroupActions chat={chat.data} />}
      </div>

      {kind === 'plan' && <PlanHeader chat={chat.data} />}

      {messages.isPending && <p>Loading messages…</p>}
      {messages.isError && <p>Messages didn’t load. Try refreshing.</p>}
      {messages.data?.length === 0 && (
        <p className="text-[15px]">No messages yet. Say hi.</p>
      )}
      {messages.data && messages.data.length > 0 && (
        <div className="grid max-h-[50vh] gap-6 overflow-y-auto pr-1 lg:max-h-[60vh]">
          {messagesByDay(messages.data).map((day) => (
            <section key={dayKey(day.date)} className="grid gap-3">
              <h3 className="text-center text-xs font-bold text-muted">
                {dayLabel(day.date)}, {shortDate(day.date)}
              </h3>
              <ul className="grid gap-3">
                {day.messages.map((message) => (
                  <Message
                    key={message.id}
                    message={message}
                    sender={byId.get(message.senderId)}
                    mine={message.senderId === user.id}
                    showName={shared}
                    poll={polls.data?.get(message.pollId)}
                    people={byId}
                  />
                ))}
              </ul>
            </section>
          ))}
          <div ref={end} />
        </div>
      )}

      <Reply chatId={chatId} kind={kind} other={others[0]} />
    </section>
  )
}
