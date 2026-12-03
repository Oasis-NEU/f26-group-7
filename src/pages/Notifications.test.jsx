import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Header from '../components/Header'
import {
  fetchNotifications,
  fetchUnreadNotifications,
  markAllNotificationsRead,
} from '../lib/notifications'
import { updateMyProfile } from '../lib/profiles'
import { postEvent } from '../lib/submit'
import { AuthContext } from '../lib/useAuth'
import CreateEvent from './CreateEvent'
import Notifications from './Notifications'
import Settings from './Settings'

vi.mock('../lib/supabase', () => ({ supabase: {} }))
vi.mock('../lib/notifications', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchNotifications: vi.fn(),
  fetchUnreadNotifications: vi.fn(),
  markAllNotificationsRead: vi.fn(() => Promise.resolve()),
  watchNotifications: () => () => {},
}))
vi.mock('../lib/messages', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchUnreadTotal: vi.fn(() => Promise.resolve(0)),
  watchMessages: () => () => {},
}))
vi.mock('../lib/submit', async (importOriginal) => ({
  ...(await importOriginal()),
  postEvent: vi.fn(() => Promise.resolve(42)),
}))
vi.mock('../lib/profiles', async (importOriginal) => ({
  ...(await importOriginal()),
  updateMyProfile: vi.fn(() => Promise.resolve()),
  isUsernameTaken: vi.fn(() => Promise.resolve(false)),
}))

const profile = {
  id: 'me',
  username: 'me_myself',
  displayName: 'Me Myself',
  avatarUrl: null,
  bio: null,
  school: 'Northeastern',
  favoriteNiches: ['Records'],
  homeStop: 'Symphony',
  privacy: 'friends',
  role: 'user',
  onboardedAt: new Date(),
  notificationPrefs: {},
}
const AUTH = {
  loading: false,
  user: { id: 'me' },
  profile,
  refreshProfile: async () => {},
}

function show(ui) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={AUTH}>
        <MemoryRouter>{ui}</MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
}

const ben = {
  id: 'ben',
  username: 'sample_ben',
  displayName: 'Ben Okafor',
  avatarUrl: null,
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchUnreadNotifications.mockResolvedValue(3)
  fetchNotifications.mockResolvedValue([
    {
      id: 1,
      kind: 'friend_accepted',
      actor: ben,
      event: null,
      chatId: null,
      detail: null,
      createdAt: new Date(),
      read: false,
    },
    {
      id: 2,
      kind: 'added_to_chat',
      actor: ben,
      event: null,
      chatId: 5,
      detail: 'plan',
      createdAt: new Date(),
      read: true,
    },
  ])
})

describe('the bell', () => {
  it('shows how many notifications are unread', async () => {
    show(<Header />)
    const bell = await screen.findByRole('link', {
      name: 'Notifications, 3 unread',
    })
    expect(within(bell).getByText('3')).toBeVisible()
  })

  it('shows no count when there are none', async () => {
    fetchUnreadNotifications.mockResolvedValue(0)
    show(<Header />)
    await waitFor(() => expect(fetchUnreadNotifications).toHaveBeenCalled())
    expect(screen.getByRole('link', { name: 'Notifications' })).toBeVisible()
  })
})

describe('the notifications page', () => {
  it('lists them, linked to what they’re about, and marks them read', async () => {
    show(<Notifications />)
    const linkTo = (href) =>
      screen.getAllByRole('link').find((a) => a.getAttribute('href') === href)
    await screen.findByText(/accepted your friend request/)
    expect(linkTo('/u/sample_ben')).toHaveTextContent(
      'New: Ben Okafor accepted your friend request',
    )
    expect(linkTo('/messages/5')).toHaveTextContent(
      'Ben Okafor invited you to a plan',
    )
    await waitFor(() => expect(markAllNotificationsRead).toHaveBeenCalled())
  })

  it('doesn’t mark anything when there’s nothing new', async () => {
    fetchNotifications.mockResolvedValue([])
    show(<Notifications />)
    expect(await screen.findByText('Nothing yet')).toBeVisible()
    expect(markAllNotificationsRead).not.toHaveBeenCalled()
  })
})

describe('notification settings', () => {
  it('saves a kind switched off', async () => {
    show(<Settings />)
    fireEvent.click(
      screen.getByLabelText('Reminders before events you’re going to'),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() =>
      expect(updateMyProfile).toHaveBeenCalledWith(
        'me',
        expect.objectContaining({ notificationPrefs: { reminder: false } }),
      ),
    )
  })
})

describe('posting an event', () => {
  const type = (label, value) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } })

  it('explains what’s missing', async () => {
    show(<CreateEvent />)
    fireEvent.click(screen.getByRole('button', { name: 'Post for approval' }))
    expect(await screen.findByText('Give it a name.')).toBeVisible()
    expect(screen.getByText('Pick the nearest stop.')).toBeVisible()
    expect(postEvent).not.toHaveBeenCalled()
  })

  it('posts it for approval', async () => {
    show(<CreateEvent />)
    type('Name', 'Zine swap')
    type('Niche', 'Books')
    type('Date', '2099-12-10')
    type('Starts', '18:00')
    type('Venue', 'Back room')
    type('Nearest T stop', 'Symphony')
    fireEvent.click(screen.getByRole('button', { name: 'Post for approval' }))
    await waitFor(() =>
      expect(postEvent).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Zine swap', stop: 'Symphony' }),
        'me',
      ),
    )
    expect(
      await screen.findByRole('heading', { name: 'Thanks!' }),
    ).toBeVisible()
    expect(
      screen.getByRole('link', { name: 'See your event' }),
    ).toHaveAttribute('href', '/events/42')
  })
})
