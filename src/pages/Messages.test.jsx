import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Header from '../components/Header'
import ShareInChat from '../components/ShareInChat'
import { fetchMyCircle } from '../lib/friends'
import {
  fetchChat,
  fetchInbox,
  fetchMessages,
  fetchUnreadTotal,
  leaveGroup,
  markRead,
  createGroup,
  sendMessage,
  startDirect,
  toChat,
  toMessage,
  watchMessages,
} from '../lib/messages'
import { AuthContext } from '../lib/useAuth'
import Messages from './Messages'
import { axeProblems } from '../test/axe'

vi.mock('../lib/supabase', () => ({ supabase: {} }))
vi.mock('../lib/friends', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchMyCircle: vi.fn(),
}))
vi.mock('../lib/plans', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchPolls: vi.fn(() => Promise.resolve(new Map())),
  watchPolls: vi.fn(() => () => {}),
}))
// Fake notifications and posts: none, and no live connection.
vi.mock('../lib/notifications', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchNotifications: vi.fn(() => Promise.resolve([])),
  fetchUnreadNotifications: vi.fn(() => Promise.resolve(0)),
  markAllNotificationsRead: vi.fn(() => Promise.resolve()),
  watchNotifications: () => () => {},
}))
vi.mock('../lib/submit', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchMyPosts: vi.fn(() => Promise.resolve([])),
}))
vi.mock('../lib/messages', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchInbox: vi.fn(),
  fetchUnreadTotal: vi.fn(),
  fetchChat: vi.fn(),
  fetchMessages: vi.fn(),
  sendMessage: vi.fn(),
  startDirect: vi.fn(),
  createGroup: vi.fn(() => Promise.resolve(3)),
  leaveGroup: vi.fn(() => Promise.resolve()),
  markRead: vi.fn(() => Promise.resolve()),
  watchMessages: vi.fn(() => () => {}),
}))

const ME = { id: 'me', username: 'me', displayName: 'Me Myself' }
const AUTH = { loading: false, user: { id: 'me' }, profile: ME }
const person = (id, displayName) => ({
  id,
  username: id,
  displayName,
  avatarUrl: null,
})
const ben = person('ben', 'Ben Okafor')
const dev = person('dev', 'Dev Shah')

const chats = [
  toChat({
    id: 1,
    kind: 'direct',
    title: null,
    last_message_at: new Date().toISOString(),
    others: [{ id: 'ben', username: 'ben', display_name: 'Ben Okafor' }],
    last_body: 'See you there.',
    last_sender: 'ben',
    unread: 2,
  }),
  toChat({
    id: 2,
    kind: 'group',
    title: 'Fenway crew',
    last_message_at: new Date().toISOString(),
    others: [],
    last_body: 'Made us a group.',
    last_sender: 'me',
    unread: 0,
  }),
]

const message = (id, senderId, body, extra = {}) =>
  toMessage({
    id,
    conversation_id: 1,
    sender_id: senderId,
    body,
    created_at: new Date().toISOString(),
    ...extra,
  })

const concert = {
  id: 7,
  title: 'NU Orchestra',
  niche: 'Live music',
  line: 'GL E',
  stop: 'Northeastern University',
  start: new Date(Date.now() + 86_400_000),
  end: null,
  change: null,
  onView: false,
}

function show(ui, path = '/messages') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={AUTH}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="messages" element={ui ?? <Messages />} />
            <Route
              path="messages/:conversationId"
              element={ui ?? <Messages />}
            />
            <Route path="events/:id" element={ui} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchInbox.mockResolvedValue(chats)
  fetchUnreadTotal.mockResolvedValue(2)
  fetchMyCircle.mockResolvedValue({
    friendships: [
      { requester_id: 'me', addressee_id: 'ben', status: 'accepted' },
      { requester_id: 'dev', addressee_id: 'me', status: 'accepted' },
    ],
    friends: [ben, dev],
    received: [],
    sent: [],
  })
  fetchChat.mockResolvedValue({
    id: 1,
    kind: 'direct',
    title: null,
    members: [ME, ben],
  })
  fetchMessages.mockResolvedValue([
    message(10, 'ben', 'Are you going to this one?', {
      event_id: 7,
      event: null,
    }),
    message(11, 'me', 'Yes!'),
  ])
  sendMessage.mockImplementation(({ body }) =>
    Promise.resolve(message(12, 'me', body)),
  )
  startDirect.mockResolvedValue(1)
})

describe('the inbox', () => {
  it('lists your chats with their last message and unread count', async () => {
    show()
    const list = await screen.findByRole('list', { name: 'Your chats' })
    expect(within(list).getByText('Ben Okafor')).toBeVisible()
    expect(within(list).getByText('See you there.')).toBeVisible()
    expect(within(list).getByLabelText('2 unread')).toBeVisible()
    expect(within(list).getByText('You: Made us a group.')).toBeVisible()
  })

  it('starts a chat with a friend', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'New message' }))
    fireEvent.click(await screen.findByRole('button', { name: /Dev Shah/ }))
    await waitFor(() => expect(startDirect).toHaveBeenCalledWith('dev'))
  })
})

describe('starting chats', () => {
  it('makes a group with the friends you pick', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'New group' }))
    fireEvent.change(await screen.findByLabelText('Group name'), {
      target: { value: 'Fenway crew' },
    })
    fireEvent.click(screen.getByLabelText('Dev Shah'))
    fireEvent.click(screen.getByRole('button', { name: 'Create group' }))
    await waitFor(() =>
      expect(createGroup).toHaveBeenCalledWith('Fenway crew', ['dev']),
    )
  })

  it('says so when your friends don’t load (not "add some first")', async () => {
    fetchMyCircle.mockRejectedValue(new Error('Failed to fetch'))
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'New message' }))
    expect(
      await screen.findByText('Your friends didn’t load. Try again.'),
    ).toBeVisible()
    expect(screen.queryByText(/Add some first/)).toBeNull()
  })
})

describe('a chat', () => {
  it('shows the messages, with shared events, and marks it read', async () => {
    show(undefined, '/messages/1')
    expect(await screen.findByText('Are you going to this one?')).toBeVisible()
    expect(screen.getByText('Yes!')).toBeVisible()
    expect(await axeProblems()).toEqual([])
    expect(
      screen.getByText('This event isn’t available any more.'),
    ).toBeVisible()
    // Read up to the newest message's own time.
    await waitFor(() =>
      expect(markRead).toHaveBeenCalledWith(1, 'me', expect.any(Date)),
    )
  })

  it('sends with Enter, and keeps Shift+Enter for new lines', async () => {
    show(undefined, '/messages/1')
    const box = await screen.findByLabelText('Message')
    fireEvent.change(box, { target: { value: 'On my way' } })
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true })
    expect(sendMessage).not.toHaveBeenCalled()
    fireEvent.keyDown(box, { key: 'Enter' })
    await waitFor(() =>
      expect(sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          chatId: 1,
          senderId: 'me',
          body: 'On my way',
        }),
      ),
    )
    await waitFor(() => expect(box).toHaveValue(''))
  })

  it('says to slow down when sending too fast, and keeps the words', async () => {
    sendMessage.mockRejectedValue({
      code: 'ES429',
      message: 'Slow down: that’s more than 20 messages in a minute.',
    })
    show(undefined, '/messages/1')
    const box = await screen.findByLabelText('Message')
    fireEvent.change(box, { target: { value: 'One more' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(
      await screen.findByText(
        'Slow down: that’s more than 20 messages in a minute.',
      ),
    ).toBeVisible()
    expect(box).toHaveValue('One more')
  })

  it('hides technical errors when a message doesn’t send', async () => {
    sendMessage.mockRejectedValue({
      code: '42501',
      message: 'new row violates row-level security policy',
    })
    show(undefined, '/messages/1')
    const box = await screen.findByLabelText('Message')
    fireEvent.change(box, { target: { value: 'Hello' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(
      await screen.findByText('That didn’t send. Try again.'),
    ).toBeVisible()
    expect(screen.queryByText(/row-level security/)).toBeNull()
  })

  it('reloads when a new message arrives', async () => {
    show(undefined, '/messages/1')
    await screen.findByText('Yes!')
    const [onMessage] = watchMessages.mock.calls.find(
      ([, options]) => options?.chatId === 1,
    )
    fetchMessages.mockResolvedValue([
      message(11, 'me', 'Yes!'),
      message(13, 'ben', 'Great!'),
    ])
    await act(async () => {
      onMessage({})
    })
    expect(await screen.findByText('Great!')).toBeVisible()
  })

  it('explains why you can’t reply to someone who isn’t your friend any more', async () => {
    fetchMyCircle.mockResolvedValue({
      friendships: [],
      friends: [],
      received: [],
      sent: [],
    })
    show(undefined, '/messages/1')
    expect(await screen.findByText(/aren’t friends any more/)).toBeVisible()
    expect(screen.queryByLabelText('Message')).toBeNull()
    // The history is still there to read.
    expect(screen.getByText('Yes!')).toBeVisible()
  })

  it('says when a chat isn’t available', async () => {
    fetchChat.mockResolvedValue(null)
    show(undefined, '/messages/99')
    expect(
      await screen.findByRole('heading', { name: 'This chat isn’t available' }),
    ).toBeVisible()
  })

  it('lets you leave a group', async () => {
    fetchChat.mockResolvedValue({
      id: 2,
      kind: 'group',
      title: 'Fenway crew',
      members: [ME, ben],
    })
    show(undefined, '/messages/2')
    fireEvent.click(await screen.findByRole('button', { name: 'Leave group' }))
    const dialog = await screen.findByRole('dialog', {
      name: 'Leave this group?',
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Leave group' }))
    await waitFor(() => expect(leaveGroup).toHaveBeenCalledWith(2, 'me'))
  })
})

describe('Share in a chat', () => {
  it('sends the event to a chat, with your note', async () => {
    show(<ShareInChat event={concert} />, '/events/7')
    fireEvent.click(screen.getByRole('button', { name: 'Share in a chat' }))
    fireEvent.change(await screen.findByLabelText('Add a note (optional)'), {
      target: { value: 'Want to go?' },
    })
    fireEvent.click(await screen.findByRole('button', { name: /Fenway crew/ }))
    await waitFor(() =>
      expect(sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({ chatId: 2, body: 'Want to go?', eventId: 7 }),
      ),
    )
    expect(await screen.findByText('Sent to Fenway crew.')).toBeVisible()
  })

  it('says so when your chats don’t load', async () => {
    fetchInbox.mockRejectedValue(new Error('Failed to fetch'))
    show(<ShareInChat event={concert} />, '/events/7')
    fireEvent.click(screen.getByRole('button', { name: 'Share in a chat' }))
    expect(
      await screen.findByText('Your chats didn’t load. Try again.'),
    ).toBeVisible()
  })

  it('says what was shared when there is no note', async () => {
    show(<ShareInChat event={concert} />, '/events/7')
    fireEvent.click(screen.getByRole('button', { name: 'Share in a chat' }))
    fireEvent.click(await screen.findByRole('button', { name: /Fenway crew/ }))
    await waitFor(() =>
      expect(sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({ body: 'Shared “NU Orchestra”' }),
      ),
    )
  })
})

describe('the header', () => {
  it('shows how many messages are unread', async () => {
    show(<Header />)
    expect(await screen.findByLabelText('2 unread')).toBeVisible()
  })
})
