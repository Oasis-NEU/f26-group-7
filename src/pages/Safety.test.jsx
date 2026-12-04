import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchEngineRuns,
  fetchPendingPosts,
  fetchReports,
  handleReport,
  reviewPost,
  toRun,
} from '../lib/admin'
import { blockPerson, fetchMyBlocks, unblockPerson } from '../lib/blocks'
import {
  fetchMyCircle,
  fetchPersonByUsername,
  fetchTheirUpcoming,
} from '../lib/friends'
import { sendReport } from '../lib/reports'
import { AuthContext } from '../lib/useAuth'
import Admin from './Admin'
import UserProfile from './UserProfile'
import { axeProblems } from '../test/axe'

// Reporting, blocking and the admin page, with the database faked.
vi.mock('../lib/supabase', () => ({ supabase: {} }))
vi.mock('../lib/friends', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchMyCircle: vi.fn(),
  fetchPersonByUsername: vi.fn(),
  fetchTheirUpcoming: vi.fn(),
}))
vi.mock('../lib/blocks', () => ({
  fetchMyBlocks: vi.fn(),
  blockPerson: vi.fn(() => Promise.resolve()),
  unblockPerson: vi.fn(() => Promise.resolve()),
}))
vi.mock('../lib/reports', async (importOriginal) => ({
  ...(await importOriginal()),
  sendReport: vi.fn(() => Promise.resolve()),
}))
vi.mock('../lib/admin', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchPendingPosts: vi.fn(),
  fetchEngineRuns: vi.fn(),
  fetchReports: vi.fn(),
  reviewPost: vi.fn(() => Promise.resolve()),
  handleReport: vi.fn(() => Promise.resolve()),
}))

const me = { id: 'me', username: 'me_myself', role: 'user' }
const AUTH = { loading: false, user: { id: 'me' }, profile: me }
const ADMIN = { ...AUTH, profile: { ...me, role: 'admin' } }

const dev = {
  id: 'dev',
  username: 'sample_dev',
  displayName: 'Dev Shah',
  avatarUrl: null,
  bio: null,
  school: 'Suffolk',
  favoriteNiches: [],
}

function show(ui, { auth = AUTH, path = '/' } = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={auth}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="*" element={ui} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchMyCircle.mockResolvedValue({
    friendships: [],
    friends: [],
    received: [],
    sent: [],
  })
  fetchPersonByUsername.mockResolvedValue(dev)
  fetchTheirUpcoming.mockResolvedValue({
    visible: false,
    going: [],
    interested: [],
  })
  fetchMyBlocks.mockResolvedValue([])
})

describe('reporting', () => {
  it('reports someone with a reason and details', async () => {
    show(<UserProfile />, { path: '/u/sample_dev' })
    fireEvent.click(
      await screen.findByRole('button', { name: 'Report @sample_dev' }),
    )
    const dialog = screen.getByRole('dialog', { name: 'Report @sample_dev' })
    expect(await axeProblems()).toEqual([])
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send report' }))
    expect(await within(dialog).findByText('Choose a reason.')).toBeVisible()
    expect(sendReport).not.toHaveBeenCalled()

    fireEvent.change(within(dialog).getByLabelText('Why?'), {
      target: { value: 'harassment' },
    })
    fireEvent.change(within(dialog).getByLabelText(/Anything else/), {
      target: { value: 'Rude in the group chat.' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send report' }))
    expect(
      await within(dialog).findByText('Thanks, we’ll take a look.'),
    ).toBeVisible()
    expect(sendReport).toHaveBeenCalledWith(
      {
        kind: 'person',
        targetId: 'dev',
        reason: 'harassment',
        details: 'Rude in the group chat.',
      },
      'me',
    )
  })
})

describe('blocking', () => {
  it('blocks after you confirm', async () => {
    show(<UserProfile />, { path: '/u/sample_dev' })
    fireEvent.click(await screen.findByRole('button', { name: 'Block' }))
    const dialog = screen.getByRole('dialog', { name: 'Block @sample_dev?' })
    expect(await axeProblems()).toEqual([])
    expect(
      within(dialog).getByText('Dev Shah can’t message you one-to-one.'),
    ).toBeVisible()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Block' }))
    await waitFor(() => expect(blockPerson).toHaveBeenCalledWith('me', 'dev'))
  })

  it('shows someone you blocked without their plans, with Unblock', async () => {
    fetchMyBlocks.mockResolvedValue([dev])
    show(<UserProfile />, { path: '/u/sample_dev' })
    expect(await screen.findByText('You blocked @sample_dev.')).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Upcoming' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add friend' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Unblock' }))
    await waitFor(() => expect(unblockPerson).toHaveBeenCalledWith('me', 'dev'))
  })

  it('has no Block or Report when logged out', async () => {
    show(<UserProfile />, {
      auth: { loading: false, user: null, profile: null },
      path: '/u/sample_dev',
    })
    await screen.findByRole('heading', { name: 'Dev Shah' })
    expect(screen.queryByRole('button', { name: 'Block' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Report/ })).toBeNull()
  })
})

describe('the admin page', () => {
  const start = new Date(Date.now() + 3 * 86_400_000)
  const zine = {
    id: 42,
    title: 'Zine swap',
    niche: 'Books',
    description: 'Bring zines.',
    venue: 'Back room',
    stop: 'Symphony',
    line: 'GL E',
    walkMinutes: 4,
    start,
    end: null,
    price: { min: 0, max: 0 },
    isFree: true,
    adultsOnly: false,
  }
  const run = (id, extra) =>
    toRun({
      id,
      source: 'northeastern',
      started_at: new Date().toISOString(),
      finished_at: new Date().toISOString(),
      dry_run: false,
      fetched: 40,
      kept: 30,
      added: 5,
      updated: 25,
      changes: [],
      skipped: {},
      error: null,
      not_set_up: null,
      ...extra,
    })

  beforeEach(() => {
    fetchPendingPosts.mockResolvedValue([
      { event: zine, poster: { id: 'ana', username: 'sample_ana' } },
    ])
    fetchEngineRuns.mockResolvedValue([
      run(2, {}),
      run(1, { source: 'suffolk', error: 'HTTP 500' }),
    ])
    fetchReports.mockResolvedValue([
      {
        id: 7,
        kind: 'event',
        reason: 'misleading',
        details: 'Wrong time.',
        status: 'open',
        createdAt: new Date(),
        reporter: { id: 'cleo', username: 'sample_cleo' },
        person: null,
        event: { id: 5, title: 'NU Orchestra', status: 'published' },
        messageBody: null,
      },
      {
        id: 8,
        kind: 'message',
        reason: 'harassment',
        details: null,
        status: 'open',
        createdAt: new Date(),
        reporter: { id: 'ana', username: 'sample_ana' },
        person: null,
        event: null,
        messageBody: 'You’re the worst.',
        messageSender: { id: 'ben', username: 'sample_ben' },
      },
      {
        id: 9,
        kind: 'person',
        reason: 'spam',
        details: null,
        status: 'open',
        createdAt: new Date(),
        reporter: { id: 'cleo', username: 'sample_cleo' },
        person: { id: 'dev', username: 'sample_dev' },
        event: null,
        messageBody: null,
        messageSender: null,
      },
    ])
  })

  it('isn’t there for anyone but admins', () => {
    show(<Admin />)
    expect(
      screen.getByRole('heading', { name: 'This stop isn’t on the line' }),
    ).toBeVisible()
    expect(fetchPendingPosts).not.toHaveBeenCalled()
  })

  it('approves or turns down posted events', async () => {
    show(<Admin />, { auth: ADMIN })
    expect(await screen.findByRole('link', { name: 'Zine swap' })).toBeVisible()
    expect(screen.queryByText('Already over')).toBeNull()
    expect(screen.getByText('@sample_ana')).toBeVisible()
    expect(await axeProblems()).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    await waitFor(() =>
      expect(reviewPost).toHaveBeenCalledWith(42, 'published'),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Turn down' }))
    await waitFor(() => expect(reviewPost).toHaveBeenCalledWith(42, 'rejected'))
  })

  it('marks a post that’s already over', async () => {
    fetchPendingPosts.mockResolvedValue([
      {
        event: { ...zine, start: new Date(Date.now() - 86_400_000) },
        poster: null,
      },
    ])
    show(<Admin />, { auth: ADMIN })
    expect(await screen.findByText('Already over')).toBeVisible()
    expect(screen.getByText('No poster on record')).toBeVisible()
  })

  it('shows engine health, warning about a failed source', async () => {
    show(<Admin />, { auth: ADMIN })
    expect(await screen.findByText('1 source needs a look.')).toBeVisible()
    const sources = screen.getByRole('list', {
      name: 'Each source’s latest run',
    })
    expect(within(sources).getByText('Failed: HTTP 500')).toBeVisible()
    expect(
      within(sources).getByText(
        'Fetched 40, kept 30 (5 new, 25 already saved)',
      ),
    ).toBeVisible()
  })

  it('says when there have only been dry runs', async () => {
    fetchEngineRuns.mockResolvedValue([run(3, { dry_run: true })])
    show(<Admin />, { auth: ADMIN })
    expect(await screen.findByText(/Only dry runs so far/)).toBeVisible()
    expect(screen.queryByText('All sources OK.')).toBeNull()
  })

  it('takes down a reported event, or dismisses a report', async () => {
    show(<Admin />, { auth: ADMIN })
    expect(await screen.findByText('You’re the worst.')).toBeVisible()
    // Only the event report can be taken down.
    const takeDown = screen.getAllByRole('button', { name: 'Take it down' })
    expect(takeDown).toHaveLength(1)
    fireEvent.click(takeDown[0])
    await waitFor(() =>
      expect(handleReport).toHaveBeenCalledWith(7, 'take_down'),
    )
    fireEvent.click(screen.getAllByRole('button', { name: 'Dismiss' })[1])
    await waitFor(() => expect(handleReport).toHaveBeenCalledWith(8, 'dismiss'))
  })

  it('deletes a reported message and says who sent it', async () => {
    show(<Admin />, { auth: ADMIN })
    expect(await screen.findByText(/Message from @sample_ben/)).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Delete message' }))
    await waitFor(() =>
      expect(handleReport).toHaveBeenCalledWith(8, 'delete_message'),
    )
  })

  it('suspends someone only after you confirm', async () => {
    show(<Admin />, { auth: ADMIN })
    fireEvent.click(
      await screen.findByRole('button', { name: 'Suspend account' }),
    )
    const dialog = screen.getByRole('dialog', {
      name: 'Suspend @sample_dev?',
    })
    expect(handleReport).not.toHaveBeenCalled()
    expect(await axeProblems()).toEqual([])
    fireEvent.click(within(dialog).getByRole('button', { name: 'Suspend' }))
    await waitFor(() => expect(handleReport).toHaveBeenCalledWith(9, 'suspend'))
  })

  it('can delete a message and suspend its sender in one go', async () => {
    show(<Admin />, { auth: ADMIN })
    fireEvent.click(
      await screen.findByRole('button', { name: 'Delete and suspend sender' }),
    )
    const dialog = screen.getByRole('dialog', {
      name: 'Suspend @sample_ben?',
    })
    expect(within(dialog).getByText('The message is deleted.')).toBeVisible()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Suspend' }))
    await waitFor(() => expect(handleReport).toHaveBeenCalledWith(8, 'suspend'))
  })
})
