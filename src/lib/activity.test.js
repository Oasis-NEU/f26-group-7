import { describe, expect, it, vi } from 'vitest'
import { ACTIVITY_COUNT, activityVerb, pickActivity } from './activity'

vi.mock('./supabase', () => ({ supabase: {} }))

const now = new Date('2026-12-02T17:00:00Z')
const at = (hours) => new Date(now.getTime() + hours * 3_600_000).toISOString()

function row(
  id,
  {
    hoursAgo = 1,
    startsIn = 48,
    change = null,
    event = true,
    status = 'going',
  } = {},
) {
  return {
    user_id: `friend-${id}`,
    status,
    created_at: at(-hoursAgo),
    event: event && {
      id,
      title: `Event ${id}`,
      start_at: at(startsIn),
      ends_at: at(startsIn + 2),
      change_type: change,
      kind: 'event',
    },
  }
}

describe('activityVerb', () => {
  it('says going or interested', () => {
    expect(activityVerb('going')).toBe('is going to')
    expect(activityVerb('interested')).toBe('is interested in')
  })
})

describe('pickActivity', () => {
  it('keeps upcoming events, newest RSVP first', () => {
    const picked = pickActivity(
      [row(1, { hoursAgo: 5 }), row(2, { hoursAgo: 1 })],
      now,
    )
    expect(picked.map((item) => item.event.id)).toEqual([2, 1])
    expect(picked[0]).toMatchObject({ userId: 'friend-2', status: 'going' })
  })

  it('leaves out events that are over, cancelled, postponed or not published', () => {
    const picked = pickActivity(
      [
        row(1, { startsIn: -5 }),
        row(2, { change: 'cancelled' }),
        row(3, { change: 'postponed' }),
        row(4, { event: false }),
        row(5),
      ],
      now,
    )
    expect(picked.map((item) => item.event.id)).toEqual([5])
  })

  it('shows at most a few', () => {
    const rows = Array.from({ length: 10 }, (_, i) =>
      row(i + 1, { hoursAgo: i + 1 }),
    )
    expect(pickActivity(rows, now)).toHaveLength(ACTIVITY_COUNT)
  })
})
