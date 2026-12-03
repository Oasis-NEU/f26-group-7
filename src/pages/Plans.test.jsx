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
import FriendsActivity from '../components/FriendsActivity'
import MakePlan from '../components/MakePlan'
import NewPoll from '../components/messages/NewPoll'
import PlanHeader from '../components/messages/PlanHeader'
import PollCard from '../components/messages/PollCard'
import { fetchFriendsActivity } from '../lib/activity'
import { fetchMyCircle } from '../lib/friends'
import {
  closePoll,
  createPlan,
  createPoll,
  setPlanAnswer,
  toPoll,
  vote,
} from '../lib/plans'
import { AuthContext } from '../lib/useAuth'

vi.mock('../lib/supabase', () => ({ supabase: {} }))
vi.mock('../lib/friends', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchMyCircle: vi.fn(),
}))
vi.mock('../lib/activity', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchFriendsActivity: vi.fn(),
}))
vi.mock('../lib/plans', async (importOriginal) => ({
  ...(await importOriginal()),
  createPlan: vi.fn(() => Promise.resolve(9)),
  setPlanAnswer: vi.fn(() => Promise.resolve()),
  createPoll: vi.fn(() => Promise.resolve(3)),
  vote: vi.fn(() => Promise.resolve()),
  closePoll: vi.fn(() => Promise.resolve()),
}))

const person = (id, displayName) => ({
  id,
  username: id,
  displayName,
  avatarUrl: null,
})
const me = person('me', 'Me Myself')
const ben = person('ben', 'Ben Okafor')
const dev = person('dev', 'Dev Shah')
const people = new Map([me, ben, dev].map((p) => [p.id, p]))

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

function show(ui) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider
        value={{ loading: false, user: { id: 'me' }, profile: me }}
      >
        <MemoryRouter initialEntries={['/events/7']}>
          <Routes>
            <Route path="events/7" element={ui} />
            <Route path="messages/:id" element={<h1>The plan chat</h1>} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
}

const poll = (votes, extra = {}) =>
  toPoll({
    id: 1,
    question: 'Where should we meet?',
    created_by: 'ben',
    closed_at: null,
    options: [
      { id: 11, label: 'At the stop', position: 1 },
      { id: 12, label: 'Coffee first', position: 2 },
    ],
    votes,
    ...extra,
  })

beforeEach(() => {
  vi.clearAllMocks()
  fetchMyCircle.mockResolvedValue({
    friendships: [],
    friends: [ben, dev],
    received: [],
    sent: [],
  })
})

describe('PlanHeader', () => {
  const chat = {
    id: 4,
    kind: 'plan',
    title: 'Plan: NU Orchestra',
    note: 'Meet at the stop?',
    event: concert,
    members: [me, ben, dev],
    answers: { me: null, ben: 'in', dev: 'maybe' },
  }

  it('shows the event, the note and where everyone stands', () => {
    show(<PlanHeader chat={chat} />)
    expect(screen.getByRole('link', { name: /NU Orchestra/ })).toHaveAttribute(
      'href',
      '/events/7',
    )
    expect(screen.getByText('Meet at the stop?')).toBeVisible()
    const where = screen.getByRole('region', { name: 'The plan' })
    expect(within(where).getByText(/Ben Okafor/)).toBeVisible()
    expect(within(where).getByText('Hasn’t answered:')).toBeVisible()
  })

  it('answers In, and takes it back', async () => {
    show(<PlanHeader chat={chat} />)
    fireEvent.click(screen.getByRole('button', { name: 'In' }))
    await waitFor(() =>
      expect(setPlanAnswer).toHaveBeenCalledWith(4, 'me', 'in'),
    )
  })

  it('tapping your answer again takes it back', async () => {
    show(
      <PlanHeader
        chat={{ ...chat, answers: { ...chat.answers, me: 'out' } }}
      />,
    )
    expect(screen.getByRole('button', { name: 'Out' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Out' }))
    await waitFor(() =>
      expect(setPlanAnswer).toHaveBeenCalledWith(4, 'me', null),
    )
  })
})

describe('PollCard', () => {
  it('shows counts and who voted', () => {
    show(
      <PollCard
        poll={poll([
          { user_id: 'ben', option_id: 11 },
          { user_id: 'dev', option_id: 11 },
        ])}
        people={people}
      />,
    )
    const stop = screen.getByRole('button', { name: /At the stop/ })
    expect(within(stop).getByText('2')).toBeVisible()
    expect(within(stop).getByText('Ben, Dev')).toBeVisible()
    expect(screen.getByText('2 votes')).toBeVisible()
  })

  it('votes, as a new vote', async () => {
    show(<PollCard poll={poll([])} people={people} />)
    fireEvent.click(screen.getByRole('button', { name: /Coffee first/ }))
    await waitFor(() => expect(vote).toHaveBeenCalledWith(1, 'me', 12, false))
  })

  it('changes your vote', async () => {
    show(
      <PollCard
        poll={poll([{ user_id: 'me', option_id: 11 }])}
        people={people}
      />,
    )
    expect(screen.getByRole('button', { name: /At the stop/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    fireEvent.click(screen.getByRole('button', { name: /Coffee first/ }))
    await waitFor(() => expect(vote).toHaveBeenCalledWith(1, 'me', 12, true))
  })

  it('takes your vote back when you tap it again', async () => {
    show(
      <PollCard
        poll={poll([{ user_id: 'me', option_id: 11 }])}
        people={people}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /At the stop/ }))
    await waitFor(() => expect(vote).toHaveBeenCalledWith(1, 'me', null, true))
  })

  it('lets only its maker close it', async () => {
    show(<PollCard poll={poll([], { created_by: 'me' })} people={people} />)
    fireEvent.click(screen.getByRole('button', { name: 'Close poll' }))
    await waitFor(() => expect(closePoll).toHaveBeenCalledWith(1))
  })

  it('has no Close for anyone else', () => {
    show(<PollCard poll={poll([])} people={people} />)
    expect(screen.queryByRole('button', { name: 'Close poll' })).toBeNull()
  })

  it('shows the result once closed, and takes no more votes', () => {
    show(
      <PollCard
        poll={poll([{ user_id: 'ben', option_id: 11 }], {
          closed_at: '2026-12-02T20:00:00Z',
        })}
        people={people}
      />,
    )
    expect(screen.getByText(/Top choice/)).toBeVisible()
    expect(screen.getByText(/Closed/)).toBeVisible()
    expect(screen.getByRole('button', { name: /Coffee first/ })).toBeDisabled()
  })
})

describe('NewPoll', () => {
  it('adds a poll with its options', async () => {
    show(<NewPoll chatId={4} />)
    fireEvent.click(screen.getByRole('button', { name: 'Poll' }))
    fireEvent.change(await screen.findByLabelText('Question'), {
      target: { value: 'Where?' },
    })
    fireEvent.change(screen.getByLabelText('Option 1'), {
      target: { value: 'Here' },
    })
    fireEvent.change(screen.getByLabelText('Option 2'), {
      target: { value: 'There' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add poll' }))
    await waitFor(() =>
      expect(createPoll).toHaveBeenCalledWith(4, 'Where?', ['Here', 'There']),
    )
  })
})

describe('MakePlan', () => {
  it('makes a plan with the friends you pick, and opens its chat', async () => {
    show(<MakePlan event={concert} />)
    fireEvent.click(screen.getByRole('button', { name: 'Make a plan' }))
    fireEvent.click(await screen.findByLabelText('Ben Okafor'))
    fireEvent.change(screen.getByLabelText('A note (optional)'), {
      target: { value: 'Meet at 7?' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Make the plan' }))
    await waitFor(() =>
      expect(createPlan).toHaveBeenCalledWith(7, ['ben'], 'Meet at 7?'),
    )
    expect(
      await screen.findByRole('heading', { name: 'The plan chat' }),
    ).toBeVisible()
  })
})

describe('MakePlan when friends don’t load', () => {
  it('says so, instead of "find some"', async () => {
    fetchMyCircle.mockRejectedValue(new Error('Failed to fetch'))
    show(<MakePlan event={concert} />)
    fireEvent.click(screen.getByRole('button', { name: 'Make a plan' }))
    expect(
      await screen.findByText('Your friends didn’t load. Try again.'),
    ).toBeVisible()
    expect(screen.queryByText(/Find some/)).toBeNull()
  })
})

describe('FriendsActivity', () => {
  it('shows what friends are going to', async () => {
    fetchFriendsActivity.mockResolvedValue([
      { userId: 'ben', status: 'going', at: new Date(), event: concert },
    ])
    show(<FriendsActivity />)
    expect(
      await screen.findByRole('heading', { name: 'Friends’ plans' }),
    ).toBeVisible()
    expect(screen.getByRole('link', { name: 'NU Orchestra' })).toHaveAttribute(
      'href',
      '/events/7',
    )
    expect(screen.getByText(/is going to/)).toBeVisible()
  })

  it('shows nothing when friends haven’t been up to anything', async () => {
    fetchFriendsActivity.mockResolvedValue([])
    show(<FriendsActivity />)
    await waitFor(() => expect(fetchFriendsActivity).toHaveBeenCalled())
    expect(screen.queryByRole('heading', { name: 'Friends’ plans' })).toBeNull()
  })
})

describe('a plan chat', () => {
  it('says "Leave plan", not "Leave group"', async () => {
    const { default: ChatView } =
      await import('../components/messages/ChatView')
    const messages = await import('../lib/messages')
    vi.spyOn(messages, 'fetchChat').mockResolvedValue({
      id: 4,
      kind: 'plan',
      title: 'Plan: NU Orchestra',
      note: null,
      event: concert,
      members: [me, ben],
      answers: { me: 'in', ben: null },
    })
    vi.spyOn(messages, 'fetchMessages').mockResolvedValue([])
    vi.spyOn(messages, 'watchMessages').mockReturnValue(() => {})
    vi.spyOn(messages, 'markRead').mockResolvedValue()
    const plans = await import('../lib/plans')
    vi.spyOn(plans, 'fetchPolls').mockResolvedValue(new Map())
    vi.spyOn(plans, 'watchPolls').mockReturnValue(() => {})
    show(<ChatView chatId={4} />)
    expect(
      await screen.findByRole('button', { name: 'Leave plan' }),
    ).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Leave group' })).toBeNull()
  })
})
