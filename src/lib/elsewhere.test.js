import { describe, expect, it } from 'vitest'
import {
  bostonTime,
  dayLabel,
  formatTime,
  groupByDay,
  isSameDay,
  longDate,
  startOfDay,
} from './dates'
import { dateRange, readFilters } from './filters'
import { dateChip, weekendRange } from './rails'
import { postProblems, toEventRow } from './submit'
import { vi } from 'vitest'

vi.mock('./supabase', () => ({ supabase: {} }))

// Run from California (npm run test:elsewhere): a visitor away from Boston
// still sees Boston's days and times, because that's where the events are.
// Every moment here is written in UTC, so the answers don't depend on the
// computer's own clock.

// Thursday, Dec 3, 2026, 10 PM in Boston (7 PM in California).
const thursdayNight = new Date('2026-12-04T03:00:00Z')

describe('away from Boston', () => {
  it('really is running somewhere else', () => {
    // Not a check of the site: just that this file ran as intended.
    expect(['America/Los_Angeles', 'America/New_York']).toContain(
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    )
  })

  it('shows Boston times', () => {
    expect(formatTime(thursdayNight)).toBe('10 PM')
    expect(longDate(thursdayNight)).toBe('Thu, Dec 3')
  })

  it('knows when Boston’s day starts', () => {
    expect(startOfDay(thursdayNight).toISOString()).toBe(
      '2026-12-03T05:00:00.000Z',
    )
    // 11:30 PM Thursday and 12:30 AM Friday in Boston are different days,
    // though both are Thursday evening in California.
    const lateThursday = new Date('2026-12-04T04:30:00Z')
    const earlyFriday = new Date('2026-12-04T05:30:00Z')
    expect(isSameDay(lateThursday, earlyFriday)).toBe(false)
    expect(groupByDay([{ start: lateThursday }, { start: earlyFriday }])).toHaveLength(2)
  })

  it('handles daylight saving', () => {
    expect(bostonTime(2026, 7, 4, 20).toISOString()).toBe(
      '2026-07-05T00:00:00.000Z',
    )
    expect(bostonTime(2026, 12, 4, 20).toISOString()).toBe(
      '2026-12-05T01:00:00.000Z',
    )
    // The night the clocks go back (Nov 1, 2026): midnight is still EDT.
    expect(bostonTime(2026, 11, 1).toISOString()).toBe(
      '2026-11-01T04:00:00.000Z',
    )
  })

  it('says Tonight for a Boston evening', () => {
    const show = {
      start: new Date('2026-12-04T01:00:00Z'), // Thu 8 PM Boston
      end: null,
      change: null,
    }
    expect(dateChip(show, new Date('2026-12-03T17:00:00Z'))).toBe(
      'Tonight · 8 PM',
    )
    expect(dayLabel(show.start)).not.toBe('')
  })

  it('works out Boston’s weekend and Today', () => {
    const { from, to } = weekendRange(thursdayNight)
    expect(from.toISOString()).toBe('2026-12-04T22:00:00.000Z') // Fri 5 PM
    expect(to.toISOString()).toBe('2026-12-07T05:00:00.000Z') // Mon 0:00
    const today = dateRange(readFilters(new URLSearchParams('when=today')), thursdayNight)
    expect(today.from.toISOString()).toBe('2026-12-03T05:00:00.000Z')
    expect(today.to.toISOString()).toBe('2026-12-04T05:00:00.000Z')
  })

  it('saves a posted event at the Boston time typed', () => {
    const post = {
      title: 'Zine swap',
      niche: 'Books',
      description: '',
      date: '2026-12-10',
      start: '19:00',
      end: '',
      venue: 'Back room',
      address: '',
      stop: 'Symphony',
      walk: '4',
      free: true,
      priceMin: '',
      priceMax: '',
      adultsOnly: false,
    }
    expect(postProblems(post, thursdayNight)).toEqual({})
    expect(toEventRow(post, 'me').start_at).toBe('2026-12-11T00:00:00.000Z')
  })
})
