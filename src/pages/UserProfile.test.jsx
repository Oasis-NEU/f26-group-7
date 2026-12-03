import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  acceptRequest,
  fetchMyCircle,
  fetchPersonByUsername,
  fetchTheirUpcoming,
  removeFriendship,
  sendRequest,
} from '../lib/friends'
import { AuthContext } from '../lib/useAuth'
import UserProfile from './UserProfile'
import { axeProblems } from '../test/axe'

vi.mock('../lib/supabase', () => ({ supabase: {} }))
vi.mock('../lib/friends', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchMyCircle: vi.fn(),
  fetchPersonByUsername: vi.fn(),
  fetchTheirUpcoming: vi.fn(),
  sendRequest: vi.fn(() => Promise.resolve()),
  acceptRequest: vi.fn(() => Promise.resolve()),
  removeFriendship: vi.fn(() => Promise.resolve()),
}))

const ME = { id: 'me' }
const LOGGED_IN = { loading: false, user: ME, profile: { id: 'me' } }
const LOGGED_OUT = { loading: false, user: null, profile: null }

const ana = {
  id: 'ana',
  username: 'ana',
  displayName: 'Ana Reyes',
  avatarUrl: null,
  bio: 'Records and jazz.',
  school: 'Northeastern',
  favoriteNiches: ['Records'],
}

function later(days) {
  const date = new Date()
  date.setDate(date.getDate() + days)
  date.setHours(19, 0, 0, 0)
  return date
}

const concert = {
  id: 5,
  title: 'Jazz Ensemble in Concert',
  start: later(2),
  end: later(2.1),
  change: null,
  line: 'GL E',
  stop: 'Symphony',
}

function circle(friendships = []) {
  return { friendships, friends: [], received: [], sent: [] }
}

function visit(auth = LOGGED_IN, path = '/u/ana') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={auth}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="u/:username" element={<UserProfile />} />
            <Route path="profile" element={<h1>Your profile</h1>} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchPersonByUsername.mockResolvedValue(ana)
  fetchMyCircle.mockResolvedValue(circle())
  fetchTheirUpcoming.mockResolvedValue({
    visible: true,
    going: [concert],
    interested: [],
  })
})

describe('UserProfile', () => {
  it('shows their profile and the events they share', async () => {
    visit()
    expect(
      await screen.findByRole('heading', { name: 'Ana Reyes' }),
    ).toBeVisible()
    expect(screen.getByText('@ana, Northeastern')).toBeVisible()
    expect(screen.getByText('Records and jazz.')).toBeVisible()
    expect(await screen.findByText('Going (1)')).toBeVisible()
    expect(
      screen.getByRole('link', { name: 'Jazz Ensemble in Concert' }),
    ).toBeVisible()
    expect(await axeProblems()).toEqual([])
  })

  it('says so when they haven’t shared their plans, without saying how', async () => {
    fetchTheirUpcoming.mockResolvedValue({
      visible: false,
      going: [],
      interested: [],
    })
    visit()
    expect(
      await screen.findByText('@ana hasn’t shared their plans with you.'),
    ).toBeVisible()
  })

  it('sends a friend request', async () => {
    visit()
    fireEvent.click(await screen.findByRole('button', { name: 'Add friend' }))
    await waitFor(() => expect(sendRequest).toHaveBeenCalledWith('me', 'ana'))
  })

  it('can cancel a request you sent', async () => {
    fetchMyCircle.mockResolvedValue(
      circle([{ requester_id: 'me', addressee_id: 'ana', status: 'pending' }]),
    )
    visit()
    fireEvent.click(await screen.findByRole('button', { name: /Request sent/ }))
    await waitFor(() =>
      expect(removeFriendship).toHaveBeenCalledWith('me', 'ana'),
    )
  })

  it('can accept or decline their request', async () => {
    fetchMyCircle.mockResolvedValue(
      circle([{ requester_id: 'ana', addressee_id: 'me', status: 'pending' }]),
    )
    visit()
    fireEvent.click(await screen.findByRole('button', { name: 'Accept' }))
    await waitFor(() => expect(acceptRequest).toHaveBeenCalledWith('me', 'ana'))
    expect(screen.getByRole('button', { name: 'Decline' })).toBeVisible()
  })

  it('shows when you’re friends, with a way to unfriend', async () => {
    fetchMyCircle.mockResolvedValue(
      circle([{ requester_id: 'me', addressee_id: 'ana', status: 'accepted' }]),
    )
    visit()
    expect(await screen.findByText('Friends')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Unfriend' }))
    await waitFor(() =>
      expect(removeFriendship).toHaveBeenCalledWith('me', 'ana'),
    )
  })

  it('shows a friendly error when the request fails', async () => {
    sendRequest.mockRejectedValueOnce(
      new Error('There’s already a request between you two.'),
    )
    visit()
    fireEvent.click(await screen.findByRole('button', { name: 'Add friend' }))
    expect(
      await screen.findByText('There’s already a request between you two.'),
    ).toBeVisible()
  })

  it('asks logged-out visitors to log in', async () => {
    visit(LOGGED_OUT)
    expect(
      await screen.findByRole('link', { name: 'Log in to add friends' }),
    ).toBeVisible()
    expect(
      screen.getByText('Log in to see what Ana Reyes is going to.'),
    ).toBeVisible()
    expect(fetchTheirUpcoming).not.toHaveBeenCalled()
  })

  it('says when there’s no one by that name', async () => {
    fetchPersonByUsername.mockResolvedValue(null)
    visit(LOGGED_IN, '/u/nobody')
    expect(
      await screen.findByRole('heading', { name: 'No one by that name' }),
    ).toBeVisible()
  })

  it('sends you to your own profile for your own username', async () => {
    fetchPersonByUsername.mockResolvedValue({ ...ana, id: 'me' })
    visit()
    expect(
      await screen.findByRole('heading', { name: 'Your profile' }),
    ).toBeVisible()
  })
})
