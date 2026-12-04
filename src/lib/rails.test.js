import { describe, expect, it } from 'vitest'
import {
  dateChip,
  defaultNotes,
  freeThisWeek,
  friendsAreGoing,
  imageAt,
  pickSpotlights,
  posterTitleSize,
  thisWeekend,
  tonight,
  topNiche,
  weekendRange,
} from './rails'

// Thursday Dec 3, 2026, 2 PM (local time).
const now = new Date(2026, 11, 3, 14)
const at = (day, hour) => new Date(2026, 11, day, hour)

function event(id, extra = {}) {
  const start = extra.start ?? at(4, 20)
  return {
    id,
    title: `Event ${id}`,
    niche: 'Live music',
    start,
    end: new Date(start.getTime() + 2 * 3_600_000),
    change: null,
    onView: false,
    going: 0,
    isFree: false,
    featured: false,
    imageUrl: 'https://example.org/photo.jpg',
    ...extra,
  }
}

const ids = (items) => items.map((item) => item.event.id)

describe('pickSpotlights', () => {
  it('puts your top recommendations first, then featured, trending, soonest', () => {
    const a = event(1, { start: at(4, 20) })
    const b = event(2, { featured: true, start: at(5, 19) })
    const c = event(3, { start: at(6, 19) })
    const d = event(4, { start: at(7, 12) })
    const picks = pickSpotlights([a, b, c, d], {
      recommended: [{ event: c, notes: ['You like Live music'] }],
      trending: [{ event: d, notes: ['12 going'] }],
      now,
    })
    expect(picks.map((p) => [p.event.id, p.label])).toEqual([
      [3, 'Recommended for you'],
      [2, 'Featured'],
      [4, 'Trending'],
    ])
    expect(picks[0].notes).toEqual(['You like Live music'])
  })

  it('fills up with the soonest, never repeating', () => {
    const picks = pickSpotlights(
      [event(1, { start: at(5, 19) }), event(2, { start: at(4, 19) })],
      {
        trending: [{ event: event(2, { start: at(4, 19) }), notes: [] }],
        now,
      },
    )
    expect(picks.map((p) => p.event.id)).toEqual([2, 1])
    expect(picks[1].label).toBe('Coming up')
  })

  it('only events with a real photo', () => {
    const noPhoto = event(1, { imageUrl: null, featured: true })
    expect(pickSpotlights([noPhoto], { now })).toEqual([])
    expect(
      pickSpotlights([noPhoto], {
        recommended: [{ event: noPhoto, notes: [] }],
        now,
      }),
    ).toEqual([])
  })

  it('never something already under way, cancelled or an exhibition', () => {
    const underway = event(1, { start: at(3, 13), featured: true })
    const off = event(2, { change: { type: 'cancelled' }, featured: true })
    const show = event(3, { onView: true, featured: true })
    expect(pickSpotlights([underway, off, show], { now })).toEqual([])
  })

  it('at most three', () => {
    const many = [1, 2, 3, 4, 5].map((id) =>
      event(id, { start: at(4, 12 + id) }),
    )
    expect(pickSpotlights(many, { now })).toHaveLength(3)
  })
})

describe('posterTitleSize', () => {
  it('shrinks as titles get longer, so they always fit', () => {
    const sizes = [
      'Bingo!',
      'Boston Ballet’s Nutcracker',
      'A Very Long Title For A Community Event Here',
      'x'.repeat(120),
    ].map(posterTitleSize)
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a))
    expect(sizes[0]).toBeGreaterThan(sizes[3])
  })
})

describe('the rows', () => {
  it('Tonight: the rest of today, with when it starts', () => {
    const items = tonight(
      [
        event(1, { start: at(3, 19) }),
        event(2, { start: at(4, 19) }),
        event(3, { start: at(3, 13) }),
      ],
      now,
    )
    expect(ids(items)).toEqual([3, 1])
    expect(items[0].notes[0]).toBe('On now, until 3 PM')
    expect(items[1].notes[0]).toBe('Starts 7 PM')
  })

  it('This weekend: Friday 5 PM to the end of Sunday', () => {
    const { from, to } = weekendRange(now)
    expect(from).toEqual(new Date(2026, 11, 4, 17))
    expect(to).toEqual(new Date(2026, 11, 7, 0))
    const items = thisWeekend(
      [
        event(1, { start: at(4, 12) }),
        event(2, { start: at(5, 20) }),
        event(3, { start: at(7, 10) }),
      ],
      now,
    )
    expect(ids(items)).toEqual([2])
  })

  it('on a Saturday, the rest of this weekend', () => {
    const saturday = new Date(2026, 11, 5, 10)
    expect(weekendRange(saturday).from).toEqual(new Date(2026, 11, 4, 17))
  })

  it('Free this week', () => {
    expect(
      ids(freeThisWeek([event(1), event(2, { isFree: true })], now)),
    ).toEqual([2])
  })

  it('Your friends are going, by first name, going before interested', () => {
    const friends = [
      { id: 'ben', displayName: 'Ben Okafor', username: 'ben' },
      { id: 'dev', displayName: null, username: 'dev_s' },
    ]
    const rsvps = [
      { userId: 'ben', status: 'going', eventId: 1 },
      { userId: 'dev', status: 'interested', eventId: 1 },
      { userId: 'dev', status: 'interested', eventId: 2 },
      { userId: 'stranger', status: 'going', eventId: 3 },
    ]
    const items = friendsAreGoing(
      [event(1), event(2), event(3)],
      rsvps,
      friends,
      now,
    )
    expect(items.map((i) => [i.event.id, i.notes])).toEqual([
      [1, ['Ben is going']],
      [2, ['dev_s is interested']],
    ])
  })

  it('a row for the busiest niche, when it has enough', () => {
    const many = [1, 2, 3, 4, 5].map((id) => event(id))
    expect(topNiche(many, now)).toMatchObject({ niche: 'Live music' })
    expect(topNiche(many.slice(0, 2), now)).toBeNull()
  })
})

describe('little pieces', () => {
  it('notes say who’s going and whether it’s free', () => {
    expect(defaultNotes(event(1, { going: 12, isFree: true }))).toEqual([
      '12 going',
      'Free',
    ])
    expect(defaultNotes(event(1))).toEqual([])
  })

  it('the date chip', () => {
    expect(dateChip(event(1, { start: at(3, 19) }), now)).toBe('Tonight · 7 PM')
    expect(dateChip(event(1, { start: at(3, 15) }), now)).toBe('Today · 3 PM')
    expect(dateChip(event(1, { start: at(4, 19) }), now)).toBe(
      'Tomorrow · 7 PM',
    )
    expect(dateChip(event(1, { start: at(6, 14) }), now)).toBe(
      'Sun, Dec 6 · 2 PM',
    )
    expect(dateChip(event(1, { start: at(3, 13) }), now)).toBe('On now')
  })

  it('a lighter Localist photo for thumbnails', () => {
    const big = 'https://localist-images.azureedge.net/photos/1/huge/a.jpg'
    expect(imageAt(big, 'thumb')).toBe(
      'https://localist-images.azureedge.net/photos/1/square_300/a.jpg',
    )
    expect(imageAt(big, 'card')).toBe(big)
    expect(imageAt('https://example.org/a.jpg', 'thumb')).toBe(
      'https://example.org/a.jpg',
    )
  })
})
