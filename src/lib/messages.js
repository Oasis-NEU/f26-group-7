import { isSameDay } from './dates'
import { EVENT_COLUMNS, toEvent } from './events'
import { fetchPeople, toPerson } from './friends'
import { supabase } from './supabase'
import { afterDrop } from './realtime'

// Chats: one-to-one and group conversations between friends (migration
// 0011). The database only lets members read or post in a chat.

// The longest message the database accepts.
export const MAX_MESSAGE = 2000

function toDate(value) {
  return value ? new Date(value) : null
}

const nameOf = (person) => person.displayName || person.username

// One chat in the inbox, in the shape pages use.
export function toChat(row) {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    lastMessageAt: toDate(row.last_message_at),
    others: (row.others ?? []).map(toPerson),
    lastBody: row.last_body,
    lastSenderId: row.last_sender,
    unread: row.unread ?? 0,
  }
}

// A group's or plan's title, or the other person's name for a one-to-one
// chat.
export function chatName(chat) {
  if (chat.kind !== 'direct') return chat.title
  return chat.others[0] ? nameOf(chat.others[0]) : 'Just you'
}

// The last message, as the inbox shows it: "You: Deal.", "Ben: I'm in."
// in a group, or just the words from the other person in a one-to-one.
export function preview(chat, myId) {
  if (!chat.lastBody) return 'No messages yet'
  if (chat.lastSenderId === myId) return `You: ${chat.lastBody}`
  if (chat.kind === 'group') {
    const sender = chat.others.find((p) => p.id === chat.lastSenderId)
    if (sender) return `${nameOf(sender).split(' ')[0]}: ${chat.lastBody}`
  }
  return chat.lastBody
}

// One message, with the event it shares (if it's still published).
export function toMessage(row) {
  return {
    id: row.id,
    chatId: row.conversation_id,
    senderId: row.sender_id,
    body: row.body,
    createdAt: new Date(row.created_at),
    event: row.event ? toEvent(row.event) : null,
    eventId: row.event_id ?? null,
    // A poll posted in the chat (see plans.js).
    pollId: row.poll_id ?? null,
  }
}

// Messages in days: [{ date, messages: [...] }, ...], oldest first.
export function messagesByDay(messages) {
  const days = []
  for (const message of messages) {
    const last = days[days.length - 1]
    if (last && isSameDay(last.date, message.createdAt)) {
      last.messages.push(message)
    } else {
      days.push({ date: message.createdAt, messages: [message] })
    }
  }
  return days
}

// Your chats, newest first.
export async function fetchInbox() {
  const { data, error } = await supabase.rpc('my_conversations')
  if (error) throw error
  return data.map(toChat)
}

// How many messages you haven't read, across all your chats.
export async function fetchUnreadTotal() {
  const { data, error } = await supabase.rpc('unread_total')
  if (error) throw error
  return data ?? 0
}

// One chat and everyone in it, or null when you're not in it (or it
// doesn't exist: the database doesn't say which). A plan also has its
// event, its note, and each member's answer (`answers`: id -> 'in',
// 'maybe', 'out' or null).
export async function fetchChat(chatId) {
  const { data, error } = await supabase
    .from('conversations')
    .select(`id,kind,title,note,event:events(${EVENT_COLUMNS})`)
    .eq('id', chatId)
    .maybeSingle()
  if (error) throw error
  if (!data) return null

  const members = await supabase
    .from('conversation_members')
    .select('user_id,plan_answer')
    .eq('conversation_id', chatId)
  if (members.error) throw members.error
  const people = await fetchPeople(members.data.map((row) => row.user_id))
  return {
    id: data.id,
    kind: data.kind,
    title: data.title,
    note: data.note ?? null,
    event: data.event ? toEvent(data.event) : null,
    members: people,
    answers: Object.fromEntries(
      members.data.map((row) => [row.user_id, row.plan_answer ?? null]),
    ),
  }
}

const MESSAGE_COLUMNS = `id,conversation_id,sender_id,body,event_id,poll_id,created_at,event:events(${EVENT_COLUMNS})`

// A chat's messages, oldest first (the latest 200).
export async function fetchMessages(chatId) {
  const { data, error } = await supabase
    .from('messages')
    .select(MESSAGE_COLUMNS)
    .eq('conversation_id', chatId)
    .order('created_at', { ascending: false })
    .limit(200)
  if (error) throw error
  return data.map(toMessage).reverse()
}

export async function sendMessage({ chatId, senderId, body, eventId = null }) {
  const { data, error } = await supabase
    .from('messages')
    .insert({
      conversation_id: chatId,
      sender_id: senderId,
      body: body.trim(),
      event_id: eventId,
    })
    .select(MESSAGE_COLUMNS)
    .single()
  if (error) throw error
  return toMessage(data)
}

// Your one-to-one chat with a friend (made the first time): its id.
export async function startDirect(otherId) {
  const { data, error } = await supabase.rpc('start_direct', {
    other: otherId,
  })
  if (error) throw error
  return data
}

// A new group with you and some of your friends: its id.
export async function createGroup(title, memberIds) {
  const { data, error } = await supabase.rpc('create_group', {
    title: title.trim(),
    members: memberIds,
  })
  if (error) throw error
  return data
}

export async function addToGroup(chatId, personId) {
  const { error } = await supabase.rpc('add_to_group', {
    conversation: chatId,
    person: personId,
  })
  if (error) throw error
}

export async function leaveGroup(chatId, myId) {
  const { error } = await supabase
    .from('conversation_members')
    .delete()
    .eq('conversation_id', chatId)
    .eq('user_id', myId)
  if (error) throw error
}

// The moment to mark a chat read up to: now, or the newest message's own
// time if that's later. Messages are timed by the database's clock, which
// can be a little ahead of this computer's, and a message mustn't stay
// unread because of that.
export function readUpTo(newest, now = new Date()) {
  return newest && newest > now ? newest : now
}

// You've read everything in a chat, up to and including `newest` (the
// newest message's time, if there are any).
export async function markRead(chatId, myId, newest = null) {
  const { error } = await supabase
    .from('conversation_members')
    .update({ last_read_at: readUpTo(newest).toISOString() })
    .eq('conversation_id', chatId)
    .eq('user_id', myId)
  if (error) throw error
}

let channels = 0

// Calls onMessage with each new message in your chats (or just one chat,
// with `chatId`) as it arrives. The database only sends ones you may read.
// After the connection drops and comes back, it's called with null:
// reload, since messages may have been missed. Returns a function that
// stops listening.
export function watchMessages(onMessage, { chatId } = {}) {
  channels += 1
  const channel = supabase
    .channel(`messages-${chatId ?? 'all'}-${channels}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        ...(chatId && { filter: `conversation_id=eq.${chatId}` }),
      },
      (change) => onMessage(change.new),
    )
    .subscribe(afterDrop(() => onMessage(null)))
  return () => supabase.removeChannel(channel)
}
