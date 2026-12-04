import { describe, expect, it, vi } from 'vitest'
import { findStop } from './stops'
import { pickTrending, trendText, toTrend } from './trending'

// Only the pure helpers are tested here, so no real Supabase connection
// (and no .env) is needed.
vi.mock('./supabase', () => ({ supabase: {} }))

const now = new Date(2026, 11, 3, 12)

function trend(id, at, extra = {}) {
  const stop = findStop(at)
  const start = new Date(now.getTime() + 86_400_000)
  return {
    eventId: id,
    going: 1,
    recentRsvps: 0,
    recentSaves: 0,
    recentShares: 0,
    event: {
      id,
      start,
      end: null,
      change: null,
      onView: false,
      location: { lat: stop.lat, lng: stop.lng },
    },
    ...extra,
  }
}

describe('toTrend', () => {
  it('reads the counts, and nothing else', () => {
    expect(
      toTrend({
        event_id: 4,
        going: 3,
        recent_rsvps: 2,
        recent_saves: 1,
        recent_shares: 0,
      }),
    ).toEqual({
      eventId: 4,
      going: 3,
      recentRsvps: 2,
      recentSaves: 1,
      recentShares: 0,
    })
  })
})

describe('trendText', () => {
  it('says what people are doing', () => {
    expect(trendText({ going: 12, recentSaves: 4, recentShares: 2 })).toBe(
      '12 going · 4 saved this week · Shared 2 times',
    )
    expect(trendText({ going: 0, recentSaves: 0, recentShares: 1 })).toBe(
      'Shared 1 time',
    )
  })

  it('still says something when only Interested counted', () => {
    expect(trendText({ going: 0, recentSaves: 0, recentShares: 0 })).toBe(
      'People are interested',
    )
  })
})

describe('pickTrending', () => {
  const list = [
    trend(1, 'Park Street'),
    trend(2, 'Symphony'),
    trend(3, 'Symphony', {
      event: { ...trend(3, 'Symphony').event, onView: true },
    }),
    trend(4, 'Massachusetts Avenue'),
  ]

  it('keeps the ones within a 15-minute walk of your stop', () => {
    const picked = pickTrending(list, 'Symphony', now)
    expect(picked.near).toBe(true)
    expect(picked.items.map((t) => t.eventId)).toEqual([2, 4])
  })

  it('shows them all when nothing is near, or there’s no stop', () => {
    expect(pickTrending([trend(1, 'Park Street')], 'Symphony', now)).toEqual({
      near: false,
      items: [trend(1, 'Park Street')],
    })
    expect(pickTrending(list, null, now).items.map((t) => t.eventId)).toEqual([
      1, 2, 4,
    ])
  })

  it('leaves out what’s cancelled or over', () => {
    const off = trend(5, 'Symphony', {
      event: { ...trend(5, 'Symphony').event, change: { type: 'cancelled' } },
    })
    expect(pickTrending([off], 'Symphony', now).items).toEqual([])
  })
})
