import { describe, expect, it } from 'vitest'
import {
  dateChip,
  defaultNotes,
  freeThisWeek,
  friendsAreGoing,
  imageAt,
  pickSpotlight,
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

describe('pickSpotlight', () => {
  it('puts your top recommendation first', () => {
    const events = [event(1, { featured: true }), event(2)]
    const pick = pickSpotlight(events, {
      recommended: [{ event: events[1], notes: ['You like Live music'] }],
      now,
    })
    expect(pick).toMatchObject({
      label: 'Recommended for you',
      notes: ['You like Live music'],
    })
    expect(pick.event.id).toBe(2)
  })

  it('then a featured event, then trending, then the soonest with a photo', () => {
    const plain = event(1, { start: at(3, 18) })
    const featured = event(2, { featured: true, start: at(5, 19) })
    expect(pickSpotlight([plain, featured], { now }).label).toBe('Featured')
    const hot = { event: plain, notes: ['12 going'] }
    expect(pickSpotlight([plain], { trending: [hot], now }).label).toBe(
      'Trending',
    )
    const noPhoto = event(3, { imageUrl: null, start: at(3, 16) })
    expect(pickSpotlight([noPhoto, plain], { now }).event.id).toBe(1)
  })

  it('never picks something already under way, cancelled or an exhibition', () => {
    const underway = event(1, { start: at(3, 13), featured: true })
    const off = event(2, { change: { type: 'cancelled' }, featured: true })
    const show = event(3, { onView: true, featured: true })
    expect(pickSpotlight([underway, off, show], { now })).toBeNull()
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
