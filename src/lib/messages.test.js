import { describe, expect, it, vi } from 'vitest'
import {
  chatName,
  messagesByDay,
  preview,
  readUpTo,
  toChat,
  toMessage,
} from './messages'

vi.mock('./supabase', () => ({ supabase: {} }))

const ben = { id: 'ben', username: 'ben', display_name: 'Ben Okafor' }
const dev = { id: 'dev', username: 'dev', display_name: 'Dev Shah' }

const direct = toChat({
  id: 1,
  kind: 'direct',
  title: null,
  last_message_at: '2026-12-02T20:00:00Z',
  others: [ben],
  last_body: 'Deal.',
  last_sender: 'ben',
  unread: 2,
})

const group = toChat({
  id: 2,
  kind: 'group',
  title: 'Fenway crew',
  last_message_at: null,
  others: [ben, dev],
  last_body: 'I’m in.',
  last_sender: 'dev',
  unread: 0,
})

describe('toChat', () => {
  it('turns an inbox row into the shape pages use', () => {
    expect(direct).toMatchObject({
      id: 1,
      kind: 'direct',
      unread: 2,
      lastSenderId: 'ben',
    })
    expect(direct.lastMessageAt).toEqual(new Date('2026-12-02T20:00:00Z'))
    expect(direct.others[0]).toMatchObject({
      id: 'ben',
      displayName: 'Ben Okafor',
    })
  })
})

describe('chatName', () => {
  it('is the group title, or the other person', () => {
    expect(chatName(group)).toBe('Fenway crew')
    expect(chatName(direct)).toBe('Ben Okafor')
  })

  it('copes with a chat where the other person left', () => {
    expect(chatName({ ...direct, others: [] })).toBe('Just you')
  })
})

describe('preview', () => {
  it('shows the last message', () => {
    expect(preview(direct, 'me')).toBe('Deal.')
  })

  it('says when it was you', () => {
    expect(preview({ ...direct, lastSenderId: 'me' }, 'me')).toBe('You: Deal.')
  })

  it('names the sender in a group, by first name', () => {
    expect(preview(group, 'me')).toBe('Dev: I’m in.')
  })

  it('says when there are no messages', () => {
    expect(preview({ ...group, lastBody: null }, 'me')).toBe('No messages yet')
  })
})

describe('messagesByDay', () => {
  it('groups messages by day, oldest first', () => {
    const at = (day, hour) =>
      toMessage({
        id: `${day}-${hour}`,
        conversation_id: 1,
        sender_id: 'ben',
        body: 'hi',
        created_at: new Date(2026, 11, day, hour).toISOString(),
      })
    const days = messagesByDay([at(1, 10), at(1, 18), at(2, 9)])
    expect(days.map((d) => d.messages.map((m) => m.id))).toEqual([
      ['1-10', '1-18'],
      ['2-9'],
    ])
  })
})

describe('toMessage', () => {
  it('keeps the shared event, and notes when it is gone', () => {
    const gone = toMessage({
      id: 1,
      conversation_id: 1,
      sender_id: 'ben',
      body: 'Look',
      created_at: '2026-12-02T20:00:00Z',
      event_id: 9,
      event: null,
    })
    expect(gone.eventId).toBe(9)
    expect(gone.event).toBeNull()
    const plain = toMessage({
      id: 2,
      conversation_id: 1,
      sender_id: 'ben',
      body: 'Hi',
      created_at: '2026-12-02T20:00:00Z',
    })
    expect(plain.eventId).toBeNull()
  })
})

describe('readUpTo', () => {
  const now = new Date('2026-12-03T17:00:00.000Z')

  it('is now, normally', () => {
    expect(readUpTo(new Date('2026-12-03T16:59:00Z'), now)).toBe(now)
    expect(readUpTo(null, now)).toBe(now)
  })

  it('is the newest message, when the database clock put it a little ahead', () => {
    const ahead = new Date('2026-12-03T17:00:00.050Z')
    expect(readUpTo(ahead, now)).toBe(ahead)
  })
})
