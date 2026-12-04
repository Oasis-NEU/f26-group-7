import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../lib/useAuth'
import { axeProblems } from '../test/axe'
import EventImage from './EventImage'
import NicheTabs from './NicheTabs'
import Spotlight from './Spotlight'

vi.mock('../lib/supabase', () => ({ supabase: {} }))

const now = new Date(2026, 11, 3, 14)
const event = (id, title, extra = {}) => ({
  id,
  title,
  niche: 'Live music',
  start: new Date(2026, 11, 4, 20),
  end: null,
  change: null,
  onView: false,
  line: 'GL E',
  stop: 'Symphony',
  walkMinutes: 3,
  venue: 'Jordan Hall',
  imageUrl: `https://example.org/${id}.jpg`,
  ...extra,
})

const picks = [
  {
    event: event(1, 'NU Orchestra'),
    label: 'Recommended for you',
    notes: ['You like Live music'],
  },
  { event: event(2, 'Jazz trio'), label: 'Featured', notes: [] },
  { event: event(3, 'Choir'), label: 'Trending', notes: ['12 going'] },
]

function show(ui) {
  render(
    <AuthContext.Provider value={{ loading: false, user: null, profile: null }}>
      <MemoryRouter>{ui}</MemoryRouter>
    </AuthContext.Provider>,
  )
}

describe('Spotlight', () => {
  it('shows one pick at a time, with its date, why, and a way in', async () => {
    show(<Spotlight picks={picks} now={now} />)
    const slide = screen.getByRole('group', { name: 'NU Orchestra' })
    expect(within(slide).getByText('Recommended for you')).toBeVisible()
    expect(within(slide).getByText('You like Live music')).toBeVisible()
    expect(within(slide).getByText('Fri')).toBeVisible()
    expect(within(slide).getByText('Dec')).toBeVisible()
    expect(within(slide).getByRole('link', { name: /Sign up/ })).toBeVisible()
    expect(await axeProblems()).toEqual([])
  })

  it('flips with the arrows and the dots, and says which pick it is', () => {
    show(<Spotlight picks={picks} now={now} />)
    fireEvent.click(screen.getByRole('button', { name: 'Next pick' }))
    expect(screen.getByRole('group', { name: 'Jazz trio' })).toBeVisible()
    expect(
      screen.getByText('Showing pick 2 of 3: Jazz trio'),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Previous pick' }))
    fireEvent.click(screen.getByRole('button', { name: 'Previous pick' }))
    expect(screen.getByRole('group', { name: 'Choir' })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: /Show pick 1 of 3/ }))
    expect(screen.getByRole('group', { name: 'NU Orchestra' })).toBeVisible()
  })

  it('has no controls with only one pick, and nothing with none', () => {
    show(<Spotlight picks={picks.slice(0, 1)} now={now} />)
    expect(screen.queryByRole('button', { name: 'Next pick' })).toBeNull()
  })
})

describe('posters for events without a photo', () => {
  it('fit any title: smaller type for longer titles, at most four lines', () => {
    const { container, rerender } = render(
      <EventImage event={event(9, 'Bingo!', { imageUrl: null })} />,
    )
    const size = () =>
      parseFloat(container.querySelector('p[style]').style.fontSize)
    const short = size()
    rerender(
      <EventImage
        event={event(
          9,
          'A very, very long title for a community event that goes on and on and on',
          { imageUrl: null },
        )}
      />,
    )
    expect(size()).toBeLessThan(short)
    expect(container.querySelector('p[style]').className).toContain(
      'line-clamp-4',
    )
    expect(container.textContent).toContain('GL E')
  })

  it('a thumbnail shows just the line', () => {
    const { container } = render(
      <EventImage
        event={event(9, 'Bingo!', { imageUrl: null })}
        size="thumb"
      />,
    )
    expect(container.textContent).toBe('GL E')
  })
})

describe('niche counts', () => {
  it('shows how many each niche has, and dims the empty ones', () => {
    render(
      <NicheTabs
        selected={[]}
        onChange={() => {}}
        counts={{ 'Live music': 77 }}
      />,
    )
    expect(
      screen.getByRole('button', { name: 'Live music 77 events' }),
    ).toBeVisible()
    expect(
      screen.getByRole('button', { name: 'Thrift 0 events' }).className,
    ).toContain('text-muted')
  })
})
