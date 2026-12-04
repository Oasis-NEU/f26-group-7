import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { searchEvents } from './lib/events'
import { fetchMyUpcoming } from './lib/myEvents'
import { fetchTrending } from './lib/trending'
import { AuthContext } from './lib/useAuth'
import { axeProblems } from './test/axe'

// Fake Supabase and events, so tests never use the network. There are
// no events, so every event page is "not on the schedule".
vi.mock('./lib/supabase', () => ({ supabase: {} }))
vi.mock('./lib/events', () => ({
  EVENT_COLUMNS: 'id',
  toEvent: (row) => row,
  SEARCH_LIMIT: 200,
  searchEvents: vi.fn(() => Promise.resolve({ events: [], capped: false })),
  fetchEvent: () => Promise.resolve(null),
  watchEvents: () => () => {},
}))
// The test browser can't draw maps (no WebGL), so a stand-in that says
// how many events it was given.
vi.mock('./components/EventMap', () => ({
  default: ({ events }) => (
    <div role="region" aria-label="Map of events">
      {events.length} pins
    </div>
  ),
}))
// Fake friends data: nobody, no requests. The real helpers (connection,
// suggestionReason...) stay.
vi.mock('./lib/friends', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchMyCircle: vi.fn(() =>
    Promise.resolve({ friendships: [], friends: [], received: [], sent: [] }),
  ),
  fetchPersonByUsername: vi.fn(() => Promise.resolve(null)),
  fetchSuggestions: vi.fn(() => Promise.resolve([])),
  fetchFriendsGoing: vi.fn(() => Promise.resolve([])),
  searchPeople: vi.fn(() => Promise.resolve([])),
}))
// Fake chats: none, nothing unread, and no live connection.
vi.mock('./lib/messages', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchInbox: vi.fn(() => Promise.resolve([])),
  fetchUnreadTotal: vi.fn(() => Promise.resolve(0)),
  watchMessages: () => () => {},
}))
// Fake polls: none, and no live connection.
vi.mock('./lib/plans', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchPolls: vi.fn(() => Promise.resolve(new Map())),
  watchPolls: vi.fn(() => () => {}),
}))
// Fake notifications and posts: none, and no live connection.
vi.mock('./lib/notifications', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchNotifications: vi.fn(() => Promise.resolve([])),
  fetchUnreadNotifications: vi.fn(() => Promise.resolve(0)),
  markAllNotificationsRead: vi.fn(() => Promise.resolve()),
  watchNotifications: () => () => {},
}))
vi.mock('./lib/submit', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchMyPosts: vi.fn(() => Promise.resolve([])),
}))
// Fake trending, friends' RSVPs, blocks and admin data: none.
vi.mock('./lib/trending', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchTrending: vi.fn(() => Promise.resolve([])),
}))
vi.mock('./lib/activity', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchFriendsActivity: vi.fn(() => Promise.resolve([])),
  fetchFriendRsvps: vi.fn(() => Promise.resolve([])),
}))
vi.mock('./lib/blocks', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchMyBlocks: vi.fn(() => Promise.resolve([])),
}))
vi.mock('./lib/admin', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchPendingPosts: vi.fn(() => Promise.resolve([])),
  fetchEngineRuns: vi.fn(() => Promise.resolve([])),
  fetchReports: vi.fn(() => Promise.resolve([])),
}))
vi.mock('./lib/myEvents', () => ({
  fetchMyUpcoming: vi.fn(() =>
    Promise.resolve({ going: [], interested: [], saved: [] }),
  ),
}))

const LOGGED_OUT = { loading: false, user: null, profile: null }

const profile = {
  id: 'user-1',
  username: 'jordan',
  displayName: 'Jordan Lee',
  avatarUrl: null,
  bio: null,
  school: 'Northeastern',
  favoriteNiches: ['Records'],
  homeStop: 'Symphony',
  privacy: 'friends',
  role: 'user',
  onboardedAt: new Date('2026-11-14T12:00:00'),
}

const LOGGED_IN = {
  loading: false,
  user: { id: 'user-1' },
  profile,
  refreshProfile: async () => {},
}

const ADMIN = { ...LOGGED_IN, profile: { ...profile, role: 'admin' } }

const NOT_ONBOARDED = {
  ...LOGGED_IN,
  profile: { ...profile, username: null, onboardedAt: null },
}

// Render the whole app as if the browser were at `path`, as someone in
// the given login state.
function visit(path, auth = LOGGED_OUT) {
  // A fresh cache for each test, so one test's data can't leak into another.
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={auth}>
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
}

// The page's title, once the page has loaded (pages load when visited).
async function pageTitle() {
  return (await screen.findByRole('heading', { level: 1 })).textContent
}

describe('pages anyone can see', () => {
  it('shows the home page at /', async () => {
    visit('/')
    expect(await pageTitle()).toBe('Find the small stuff')
    expect(await screen.findByText(/No events this week yet/)).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent(
      '0 small things happening near the T this week.',
    )
  })

  it('searches with the filters in the address', async () => {
    visit('/?q=vinyl&when=weekend&niche=Records')
    expect(
      await screen.findByText('0 results for “vinyl” this weekend.'),
    ).toBeVisible()
    // (Home also runs the same search without niches, for the counts.)
    expect(searchEvents).toHaveBeenCalledWith(
      expect.objectContaining({
        q: 'vinyl',
        when: 'weekend',
        niches: ['Records'],
      }),
    )
    expect(screen.getByRole('button', { name: /^Records/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('shows a map on Home that opens Explore with the same filters', async () => {
    visit('/?q=vinyl&when=weekend')
    expect(
      await screen.findByRole('region', { name: 'Map of events' }),
    ).toBeVisible()
    expect(
      screen.getByRole('link', { name: 'Open the full map' }),
    ).toHaveAttribute('href', '/explore?q=vinyl&when=weekend')
  })

  it('shows exhibitions in their own row, not the timetable', async () => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const show = {
      id: 30,
      title: 'Student print show',
      niche: 'Galleries',
      onView: true,
      start: new Date(today.getTime() - 5 * 86_400_000),
      end: new Date(today.getTime() + 20 * 86_400_000),
      change: null,
      location: { lat: 42.3378, lng: -71.0872 },
      line: 'OL',
      stop: 'Ruggles',
    }
    searchEvents.mockImplementationOnce(() =>
      Promise.resolve({ events: [show], capped: false }),
    )
    visit('/')

    expect(
      await screen.findByRole('heading', { name: 'On view' }),
    ).toBeVisible()
    expect(screen.getByText(/^On view through/)).toBeVisible()
    // Only in the On view row: the timetable has nothing at a time.
    expect(
      screen.getAllByRole('link', { name: 'Student print show' }),
    ).toHaveLength(1)
    expect(
      screen.getByText(/Nothing at a set time this week yet/),
    ).toBeVisible()
  })

  it('offers to clear filters when nothing matches', async () => {
    visit('/?price=free')
    expect(
      await screen.findByText('Nothing matches these filters'),
    ).toBeVisible()
    expect(
      screen.getAllByRole('button', { name: 'Clear filters' }).length,
    ).toBeGreaterThan(0)
  })

  it.each([
    ['/explore', 'Explore'],
    ['/welcome', 'Find the small stuff'],
    ['/login', 'Log in'],
    ['/signup', 'Sign up'],
    ['/privacy', 'Privacy and sources'],
  ])('shows the right page at %s', async (path, title) => {
    visit(path)
    expect(await pageTitle()).toBe(title)
  })

  it('shows the event page for an event address', async () => {
    visit('/events/12')
    expect(
      await screen.findByRole('heading', {
        name: 'This event isn’t on the schedule',
      }),
    ).toBeVisible()
  })

  it('says so when there is no one with that username', async () => {
    visit('/u/aidan')
    expect(
      await screen.findByRole('heading', { name: 'No one by that name' }),
    ).toBeVisible()
    expect(
      screen.getByText('There’s no one called @aidan on Espial.'),
    ).toBeVisible()
  })

  it('shows the not-found page for unknown addresses', async () => {
    visit('/no-such-page')
    expect(await pageTitle()).toMatch(/isn’t on the line/)
  })
})

describe('pages that need an account', () => {
  it.each([
    '/messages',
    '/friends',
    '/profile',
    '/notifications',
    '/settings',
    '/events/new',
    '/admin',
    '/onboarding',
  ])('sends logged-out visitors from %s to Log in', async (path) => {
    visit(path)
    expect(await pageTitle()).toBe('Log in')
  })

  it.each([
    ['/messages', 'Messages'],
    ['/messages/5', 'Messages'],
    ['/friends', 'Friends'],
    ['/profile', 'Jordan Lee'],
    ['/notifications', 'Notifications'],
    ['/settings', 'Settings'],
    ['/events/new', 'Post an event'],
  ])('shows %s when logged in', async (path, title) => {
    visit(path, LOGGED_IN)
    expect(await pageTitle()).toBe(title)
  })

  it('shows /admin only to admins', async () => {
    visit('/admin', LOGGED_IN)
    expect(await pageTitle()).toBe('This stop isn’t on the line')
  })

  it('shows /admin, and the header link, to admins', async () => {
    visit('/admin', ADMIN)
    expect(await pageTitle()).toBe('Admin')
    expect(screen.getByRole('link', { name: 'Admin' })).toHaveAttribute(
      'href',
      '/admin',
    )
    expect(
      await screen.findByText('Nothing waiting. All caught up.'),
    ).toBeVisible()
    expect(screen.getByText(/No runs recorded yet/)).toBeVisible()
    expect(screen.getByText('No reports.')).toBeVisible()
  })

  it('has no Admin link for everyone else', async () => {
    visit('/', LOGGED_IN)
    expect(screen.queryByRole('link', { name: 'Admin' })).toBeNull()
  })

  it('lists your upcoming events on your profile', async () => {
    const start = new Date(Date.now() + 86_400_000)
    fetchMyUpcoming.mockResolvedValueOnce({
      going: [
        {
          id: 7,
          title: 'Knit and sip',
          start,
          end: new Date(start.getTime() + 7_200_000),
          change: null,
          line: 'GL D',
          stop: 'Longwood',
        },
      ],
      interested: [],
      saved: [],
    })
    visit('/profile', LOGGED_IN)

    expect(await screen.findByText('Going (1)')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Knit and sip' })).toHaveAttribute(
      'href',
      '/events/7',
    )
  })

  it('suggests finding events when your profile has none', async () => {
    visit('/profile', LOGGED_IN)
    expect(await screen.findByText('Nothing yet')).toBeVisible()
  })

  it('welcomes you back by first name', async () => {
    visit('/', LOGGED_IN)
    expect(await pageTitle()).toBe('Welcome back, Jordan')
  })

  describe('Spotlight, Recommended and Trending', () => {
    // A Records event at Symphony this week: Jordan likes Records and
    // lives at Symphony.
    const start = new Date(Date.now() + 86_400_000)
    const nearby = {
      id: 9,
      title: 'Crate digging night',
      niche: 'Records',
      start,
      end: new Date(start.getTime() + 7_200_000),
      change: null,
      location: { lat: 42.342687, lng: -71.085056 },
      line: 'GL E',
      stop: 'Symphony',
      onView: false,
      // The spotlight only shows events with a real photo.
      imageUrl: 'https://example.org/crates.jpg',
    }

    // A second event a day later, also at Symphony: when one event takes
    // the spotlight, the other fills the rows below.
    const later = {
      ...nearby,
      id: 10,
      title: 'Zine swap',
      niche: 'Books',
      imageUrl: null, // so it's never in the spotlight, only the rows
      start: new Date(start.getTime() + 86_400_000),
      end: new Date(start.getTime() + 93_600_000),
    }

    function thisWeek(events = [nearby, later]) {
      searchEvents.mockImplementation(() =>
        Promise.resolve({ events, capped: false }),
      )
    }

    const trend = (event, going, recentSaves = 0) => ({
      eventId: event.id,
      event,
      going,
      recentRsvps: 0,
      recentSaves,
      recentShares: 0,
    })

    afterEach(() => {
      searchEvents.mockImplementation(() =>
        Promise.resolve({ events: [], capped: false }),
      )
      fetchTrending.mockImplementation(() => Promise.resolve([]))
    })

    it('spotlights your top recommendation, with why', async () => {
      thisWeek()
      visit('/', LOGGED_IN)
      const spotlight = await screen.findByRole('group', {
        name: 'Crate digging night',
      })
      expect(within(spotlight).getByText('Recommended for you')).toBeVisible()
      expect(within(spotlight).getByText('You like Records')).toBeVisible()
      expect(within(spotlight).getByText(/min from Symphony/)).toBeVisible()
      expect(
        within(spotlight).getByRole('button', { name: 'Going' }),
      ).toBeVisible()
      expect(await axeProblems()).toEqual([])
    })

    it('recommends more below it, without repeating the spotlight', async () => {
      thisWeek()
      visit('/', LOGGED_IN)
      const row = await screen.findByRole('region', {
        name: 'Recommended for you',
      })
      expect(
        within(row).getByRole('link', { name: 'Zine swap' }),
      ).toHaveAttribute('href', '/events/10')
      expect(
        within(row).queryByRole('link', { name: 'Crate digging night' }),
      ).toBeNull()
    })

    it('shows what’s trending near your stop, with counts', async () => {
      thisWeek()
      fetchTrending.mockResolvedValue([trend(later, 12, 3)])
      visit('/', LOGGED_IN)
      const section = await screen.findByRole('region', {
        name: 'Trending near Symphony',
      })
      expect(
        within(section).getByText('12 going · 3 saved this week'),
      ).toBeVisible()
    })

    it('shows trending, but no recommendations, when logged out', async () => {
      thisWeek()
      fetchTrending.mockResolvedValue([trend(nearby, 5), trend(later, 2)])
      visit('/')
      // The top trending event takes the spotlight; the next is in the row.
      const spotlight = await screen.findByRole('group', {
        name: 'Crate digging night',
      })
      expect(within(spotlight).getByText('Trending')).toBeVisible()
      expect(
        within(spotlight).getByRole('link', { name: /Sign up/ }),
      ).toBeVisible()
      const row = screen.getByRole('region', { name: 'Trending this week' })
      expect(within(row).getByRole('link', { name: 'Zine swap' })).toBeVisible()
      expect(
        screen.queryByRole('region', { name: 'Recommended for you' }),
      ).toBeNull()
    })

    it('says so, kindly, when a niche has nothing this week', async () => {
      visit('/?niche=Thrift', LOGGED_IN)
      expect(
        await screen.findByText('No Thrift events this week yet'),
      ).toBeVisible()
      expect(
        screen.getByRole('button', { name: 'Look at the next 30 days' }),
      ).toBeVisible()
      expect(
        screen.getByRole('link', { name: 'Know one? Post it' }),
      ).toHaveAttribute('href', '/events/new')
    })

    it('are hidden while filters are on', async () => {
      thisWeek()
      fetchTrending.mockResolvedValue([trend(nearby, 2)])
      visit('/?when=today', LOGGED_IN)
      await screen.findAllByRole('link', { name: 'Crate digging night' })
      expect(
        screen.queryByRole('region', { name: 'Recommended for you' }),
      ).toBeNull()
      expect(screen.queryByRole('region', { name: /Trending/ })).toBeNull()
    })
  })

  it('sends logged-in people away from Log in and Sign up', async () => {
    visit('/login', LOGGED_IN)
    expect(await pageTitle()).toBe('Welcome back, Jordan')
  })
})

describe('onboarding', () => {
  it('comes first for people who have not finished it', async () => {
    visit('/', NOT_ONBOARDED)
    expect(await pageTitle()).toBe('Welcome aboard')
  })

  it('also comes first on public pages', async () => {
    visit('/explore', NOT_ONBOARDED)
    expect(await pageTitle()).toBe('Welcome aboard')
  })

  it('is skipped once finished', async () => {
    visit('/onboarding', LOGGED_IN)
    expect(await pageTitle()).toBe('Welcome back, Jordan')
  })

  it('isn’t where a profile that didn’t load sends you', async () => {
    const refreshProfile = vi.fn(async () => {})
    visit('/', { ...LOGGED_IN, profile: null, profileFailed: true, refreshProfile })
    expect(await pageTitle()).toBe('We couldn’t load your profile')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(refreshProfile).toHaveBeenCalled())
  })
})

describe('header', () => {
  it('shows Log in and Sign up, not account pages, when logged out', async () => {
    visit('/explore')
    expect(screen.getByRole('link', { name: 'Log in' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'Sign up' })).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Messages' })).toBeNull()
  })

  it('shows account pages and your avatar when logged in', async () => {
    visit('/explore', LOGGED_IN)
    expect(screen.getByRole('link', { name: 'Messages' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'JL, your profile' })).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Log in' })).toBeNull()
  })

  it('only marks Feed as current on the home page', async () => {
    visit('/explore')
    expect(screen.getByRole('link', { name: 'Explore' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(screen.getByRole('link', { name: 'Feed' })).not.toHaveAttribute(
      'aria-current',
    )
  })

  it('links to Privacy from the footer of every page', async () => {
    visit('/explore')
    expect(screen.getByRole('link', { name: 'Privacy' })).toHaveAttribute(
      'href',
      '/privacy',
    )
    expect(
      screen.getByRole('link', { name: 'Where events come from' }),
    ).toHaveAttribute('href', '/privacy#sources')
  })

  it('hides the nav on login and signup screens', async () => {
    visit('/login')
    expect(screen.queryByRole('link', { name: 'Explore' })).toBeNull()
  })
})

// Every page, as visitors, members and admins see it (with no data, so
// the empty states are checked too). See src/test/axe.js.
describe('accessibility', () => {
  it.each([
    ['/', LOGGED_OUT],
    ['/explore', LOGGED_OUT],
    ['/events/12', LOGGED_OUT],
    ['/u/aidan', LOGGED_OUT],
    ['/welcome', LOGGED_OUT],
    ['/login', LOGGED_OUT],
    ['/signup', LOGGED_OUT],
    ['/no-such-page', LOGGED_OUT],
    ['/privacy', LOGGED_OUT],
    ['/', LOGGED_IN],
    ['/messages', LOGGED_IN],
    ['/friends', LOGGED_IN],
    ['/profile', LOGGED_IN],
    ['/notifications', LOGGED_IN],
    ['/settings', LOGGED_IN],
    ['/events/new', LOGGED_IN],
    ['/admin', ADMIN],
    ['/onboarding', NOT_ONBOARDED],
  ])('finds no problems on %s', async (path, auth) => {
    visit(path, auth)
    await screen.findByRole('heading', { level: 1 })
    // Let the page's data (all faked) arrive.
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(await axeProblems()).toEqual([])
  })
})
