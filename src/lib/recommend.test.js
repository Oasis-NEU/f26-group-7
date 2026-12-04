import { describe, expect, it } from 'vitest'
import { friendsText, recommend, shorten } from './recommend'
import { findStop } from './stops'

const now = new Date(2026, 11, 3, 12)
const symphony = findStop('Symphony')
const park = findStop('Park Street')

function event(id, { niche = 'Film', at = park, hours = 24, ...rest } = {}) {
  const start = new Date(now.getTime() + hours * 3_600_000)
  return {
    id,
    title: `Event ${id}`,
    niche,
    start,
    end: new Date(start.getTime() + 7_200_000),
    change: null,
    onView: false,
    location: { lat: at.lat, lng: at.lng },
    ...rest,
  }
}

const me = { favoriteNiches: ['Records'], homeStop: 'Symphony' }
const ben = { id: 'ben', username: 'ben', displayName: 'Ben Okafor' }
const dev = { id: 'dev', username: 'dev', displayName: 'Dev Shah' }
const cleo = { id: 'cleo', username: 'cleo_p', displayName: null }
const none = { going: [], interested: [] }

const ids = (picks) => picks.map((pick) => pick.event.id)

describe('friendsText', () => {
  it('names one or two friends, then counts the rest', () => {
    expect(friendsText(['Ben'], 'going')).toBe('Ben is going')
    expect(friendsText(['Ben', 'Dev'], 'going')).toBe('Ben and Dev are going')
    expect(friendsText(['Ben', 'Dev', 'Cleo'], 'interested')).toBe(
      'Ben and 2 friends are interested',
    )
  })
})

describe('recommend', () => {
  it('says why: your niche and the walk from your stop', () => {
    const [pick] = recommend({
      events: [event(1, { niche: 'Records', at: symphony })],
      profile: me,
      mine: none,
      now,
    })
    expect(pick.reasons).toEqual(['You like Records', '1 min from Symphony'])
  })

  it('leaves out events with no reason at all', () => {
    expect(
      recommend({ events: [event(1)], profile: me, mine: none, now }),
    ).toEqual([])
  })

  it('names friends going, by first name (or username)', () => {
    const [pick] = recommend({
      events: [event(1)],
      profile: me,
      mine: none,
      friends: [ben, cleo],
      friendRsvps: [
        { userId: 'ben', status: 'going', eventId: 1 },
        { userId: 'cleo', status: 'going', eventId: 1 },
      ],
      now,
    })
    expect(pick.reasons).toEqual(['Ben and cleo_p are going'])
  })

  it('ignores RSVPs from people who aren’t your friends', () => {
    expect(
      recommend({
        events: [event(1)],
        profile: me,
        mine: none,
        friends: [ben],
        friendRsvps: [{ userId: 'stranger', status: 'going', eventId: 1 }],
        now,
      }),
    ).toEqual([])
  })

  it('suggests things like what you’re going to', () => {
    const concert = event(50, { niche: 'Live music', title: 'NU Orchestra' })
    const [pick] = recommend({
      events: [event(1, { niche: 'Live music' })],
      profile: me,
      mine: { going: [concert], interested: [] },
      now,
    })
    expect(pick.reasons).toEqual(['Like NU Orchestra, which you’re going to'])
  })

  it('counts trending as a reason', () => {
    const [pick] = recommend({
      events: [event(1)],
      profile: me,
      mine: none,
      trendingIds: new Set([1]),
      now,
    })
    expect(pick.reasons).toEqual(['Trending'])
  })

  it('ranks by how many reasons and how strong, then soonest', () => {
    const picks = recommend({
      events: [
        event(1, { hours: 2 }), // trending only
        event(2, { niche: 'Records', hours: 3 }), // niche
        event(3, { niche: 'Records', at: symphony, hours: 4 }), // niche + close
        event(4, { hours: 5 }), // two friends going
        event(5, { hours: 1, niche: 'Records' }), // niche, sooner than 2 (a third Records, so 1 instead)
      ],
      profile: me,
      mine: none,
      friends: [ben, dev],
      friendRsvps: [
        { userId: 'ben', status: 'going', eventId: 4 },
        { userId: 'dev', status: 'going', eventId: 4 },
      ],
      trendingIds: new Set([1]),
      now,
    })
    expect(ids(picks)).toEqual([4, 3, 5, 1])
  })

  it('takes at most two from one niche while there’s something else', () => {
    const picks = recommend({
      events: [
        event(1, { niche: 'Records', at: symphony, hours: 1 }),
        event(2, { niche: 'Records', at: symphony, hours: 2 }),
        event(3, { niche: 'Records', at: symphony, hours: 3 }),
        event(4, { hours: 4 }), // trending only
        event(5, { hours: 5 }), // trending only
      ],
      profile: me,
      mine: none,
      trendingIds: new Set([4, 5]),
      now,
    })
    expect(ids(picks)).toEqual([1, 2, 4, 5])
  })

  it('still fills all four from one niche when that’s all there is', () => {
    const picks = recommend({
      events: [1, 2, 3, 4, 5].map((id) =>
        event(id, { niche: 'Records', hours: id }),
      ),
      profile: me,
      mine: none,
      now,
    })
    expect(ids(picks)).toEqual([1, 2, 3, 4])
  })

  it('shows at most two reasons, strongest first', () => {
    const [pick] = recommend({
      events: [event(1, { niche: 'Records', at: symphony })],
      profile: me,
      mine: none,
      friends: [ben],
      friendRsvps: [{ userId: 'ben', status: 'going', eventId: 1 }],
      trendingIds: new Set([1]),
      now,
    })
    expect(pick.reasons).toEqual(['You like Records', 'Ben is going'])
  })

  it('leaves out what you’ve already answered, exhibitions, and anything off or over', () => {
    const going = event(1, { niche: 'Records' })
    const picks = recommend({
      events: [
        going,
        event(2, { niche: 'Records', onView: true }),
        event(3, { niche: 'Records', change: { type: 'cancelled' } }),
        event(4, { niche: 'Records', hours: -5 }),
        event(5, { niche: 'Records' }),
      ],
      profile: me,
      mine: { going: [going], interested: [] },
      now,
    })
    expect(ids(picks)).toEqual([5])
  })

  it('works without a home stop or niches', () => {
    expect(
      recommend({
        events: [event(1)],
        profile: { favoriteNiches: [], homeStop: null },
        mine: none,
        trendingIds: new Set([1]),
        now,
      }),
    ).toHaveLength(1)
  })
})

describe('shorten', () => {
  it('keeps short titles, and cuts long ones at a word', () => {
    expect(shorten('NU Orchestra')).toBe('NU Orchestra')
    expect(
      shorten('DECEMBER FIRST FRIDAY // THE WORLD SPINS TO BRING US CLOSER'),
    ).toBe('DECEMBER FIRST FRIDAY // THE…')
  })
})
