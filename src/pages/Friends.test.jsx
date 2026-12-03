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
import FriendsGoing from '../components/FriendsGoing'
import {
  fetchFriendsGoing,
  fetchMyCircle,
  fetchSuggestions,
  searchPeople,
} from '../lib/friends'
import { AuthContext } from '../lib/useAuth'
import Friends from './Friends'

vi.mock('../lib/supabase', () => ({ supabase: {} }))
vi.mock('../lib/friends', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchMyCircle: vi.fn(),
  fetchSuggestions: vi.fn(),
  searchPeople: vi.fn(),
  fetchFriendsGoing: vi.fn(),
}))

const AUTH = {
  loading: false,
  user: { id: 'me' },
  profile: { id: 'me', school: 'Northeastern' },
}

const person = (id, extra = {}) => ({
  id,
  username: id,
  displayName: `${id[0].toUpperCase()}${id.slice(1)} Example`,
  avatarUrl: null,
  bio: null,
  school: 'Northeastern',
  favoriteNiches: [],
  ...extra,
})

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

const section = (name) =>
  screen
    .getByRole('heading', { name: new RegExp(`^${name}`) })
    .closest('section')

beforeEach(() => {
  vi.clearAllMocks()
  fetchMyCircle.mockResolvedValue({
    friendships: [
      { requester_id: 'me', addressee_id: 'ana', status: 'accepted' },
      { requester_id: 'ben', addressee_id: 'me', status: 'pending' },
      { requester_id: 'me', addressee_id: 'cleo', status: 'pending' },
    ],
    friends: [person('ana')],
    received: [person('ben')],
    sent: [person('cleo')],
  })
  fetchSuggestions.mockResolvedValue([
    {
      person: person('dev'),
      mutualFriends: 2,
      sharedEvents: 0,
      sameSchool: false,
    },
  ])
  searchPeople.mockResolvedValue([person('eve')])
})

describe('Friends', () => {
  it('lists requests, friends and requests you sent', async () => {
    show(<Friends />)
    await screen.findByRole('heading', { name: 'Friend requests (1)' })
    expect(
      within(section('Friend requests')).getByText('Ben Example'),
    ).toBeVisible()
    expect(
      within(section('Friend requests')).getByRole('button', {
        name: 'Accept',
      }),
    ).toBeVisible()
    expect(
      within(section('Your friends')).getByText('Ana Example'),
    ).toBeVisible()
    expect(
      within(section('Requests you sent')).getByRole('button', {
        name: /Request sent/,
      }),
    ).toBeVisible()
  })

  it('links people to their pages', async () => {
    show(<Friends />)
    expect(
      await screen.findByRole('link', { name: 'Ana Example' }),
    ).toHaveAttribute('href', '/u/ana')
  })

  it('suggests people, with why', async () => {
    show(<Friends />)
    await screen.findByRole('heading', { name: 'People you might know' })
    expect(
      within(section('People you might know')).getByText('2 friends in common'),
    ).toBeVisible()
    expect(
      within(section('People you might know')).getByRole('button', {
        name: 'Add friend',
      }),
    ).toBeVisible()
  })

  it('starts by finding people at your school, then searches by name', async () => {
    show(<Friends />)
    await waitFor(() =>
      expect(searchPeople).toHaveBeenCalledWith(
        { text: '', school: 'Northeastern' },
        'me',
      ),
    )
    expect(await screen.findByText('Eve Example')).toBeVisible()

    fireEvent.change(screen.getByLabelText('Name or username'), {
      target: { value: 'eve' },
    })
    await waitFor(() =>
      expect(searchPeople).toHaveBeenCalledWith(
        { text: 'eve', school: 'Northeastern' },
        'me',
      ),
    )
  })

  it('helps when you have no friends yet', async () => {
    fetchMyCircle.mockResolvedValue({
      friendships: [],
      friends: [],
      received: [],
      sent: [],
    })
    show(<Friends />)
    expect(await screen.findByText('No friends yet')).toBeVisible()
    expect(
      screen.queryByRole('heading', { name: /Friend requests/ }),
    ).toBeNull()
  })
})

describe('FriendsGoing', () => {
  it('shows your friends going to an event', async () => {
    fetchFriendsGoing.mockResolvedValue([person('ana')])
    show(<FriendsGoing eventId={7} />)
    expect(await screen.findByText('1 friend going')).toBeVisible()
    expect(screen.getByRole('link', { name: /Ana Example/ })).toHaveAttribute(
      'href',
      '/u/ana',
    )
    expect(fetchFriendsGoing).toHaveBeenCalledWith(7, ['ana'])
  })

  it('shows nothing when no friends are going', async () => {
    fetchFriendsGoing.mockResolvedValue([])
    show(<FriendsGoing eventId={7} />)
    await waitFor(() => expect(fetchFriendsGoing).toHaveBeenCalled())
    expect(screen.queryByText(/going/)).toBeNull()
  })
})
