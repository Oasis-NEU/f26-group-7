import { describe as group, expect, it, vi } from 'vitest'
import { changeFrom, describe, isOn } from './notifications'

vi.mock('./supabase', () => ({ supabase: {} }))

const ben = { id: 'ben', username: 'sample_ben', displayName: 'Ben Okafor' }
const start = new Date(2026, 11, 5, 20, 0)
const concert = { id: 7, title: 'NU Orchestra', start, change: null }
const note = (kind, extra = {}) => ({
  kind,
  actor: null,
  event: null,
  chatId: null,
  detail: null,
  ...extra,
})

group('describe', () => {
  it('words each kind, and links somewhere useful', () => {
    expect(describe(note('friend_request', { actor: ben }))).toEqual({
      text: 'Ben Okafor wants to be your friend',
      to: '/friends',
    })
    expect(describe(note('friend_accepted', { actor: ben }))).toEqual({
      text: 'Ben Okafor accepted your friend request',
      to: '/u/sample_ben',
    })
    expect(
      describe(
        note('added_to_chat', { actor: ben, chatId: 3, detail: 'plan' }),
      ),
    ).toEqual({ text: 'Ben Okafor invited you to a plan', to: '/messages/3' })
    expect(
      describe(
        note('added_to_chat', { actor: ben, chatId: 3, detail: 'group' }),
      ).text,
    ).toBe('Ben Okafor added you to a group')
    expect(
      describe(note('friend_going', { actor: ben, event: concert })),
    ).toEqual({
      text: 'Ben Okafor is going to NU Orchestra too',
      to: '/events/7',
    })
    expect(
      describe(note('event_reviewed', { event: concert, detail: 'published' })),
    ).toEqual({ text: 'Your event “NU Orchestra” is live', to: '/events/7' })
    expect(
      describe(note('event_reviewed', { event: concert, detail: 'rejected' })),
    ).toEqual({
      text: 'Your event “NU Orchestra” wasn’t approved',
      to: '/profile',
    })
  })

  it('says what changed about an event', () => {
    expect(
      describe(note('event_changed', { event: concert, detail: 'cancelled::' }))
        .text,
    ).toBe('NU Orchestra: Cancelled')
    expect(
      describe(
        note('event_changed', {
          event: concert,
          detail: 'detour::Summer St atrium',
        }),
      ).text,
    ).toBe('NU Orchestra: Venue change: now at Summer St atrium')
    expect(
      describe(
        note('event_changed', {
          event: concert,
          detail: 'delayed:2026-12-06 02:00:00+00:',
        }),
      ).text,
    ).toMatch(/^NU Orchestra: Delayed: now /)
  })

  it('reminds you a day ahead, and again soon before', () => {
    expect(
      describe(note('reminder', { event: concert, detail: '24h' })).text,
    ).toMatch(/^Reminder: NU Orchestra, \w+ at 8 PM$/)
    expect(
      describe(note('reminder', { event: concert, detail: '2h' })).text,
    ).toBe('NU Orchestra starts soon (8 PM)')
  })

  it('copes when the person or event is gone', () => {
    expect(describe(note('friend_request')).text).toBe(
      'Someone wants to be your friend',
    )
    expect(describe(note('reminder')).to).toBe('/profile')
  })
})

group('changeFrom', () => {
  it('reads the change, the new time and the new venue', () => {
    const change = changeFrom('delayed:2026-12-06 02:00:00+00:')
    expect(change.type).toBe('delayed')
    expect(change.newStart.toISOString()).toBe('2026-12-06T02:00:00.000Z')
    expect(change.newVenue).toBeNull()
    expect(changeFrom('detour::Hall: room 2')).toEqual({
      type: 'detour',
      newStart: null,
      newVenue: 'Hall: room 2',
    })
  })
})

group('isOn', () => {
  it('is on unless switched off', () => {
    expect(isOn({}, 'reminder')).toBe(true)
    expect(isOn(null, 'reminder')).toBe(true)
    expect(isOn({ reminder: false }, 'reminder')).toBe(false)
    expect(isOn({ reminder: true }, 'reminder')).toBe(true)
  })
})
