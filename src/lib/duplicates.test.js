import { describe, expect, it } from 'vitest'
import { dropDuplicates, isSameEvent } from './duplicates'

function listing(id, source, extra = {}) {
  return {
    id,
    source,
    title: 'Subhah Agarwal: Live in Boston!',
    start: new Date('2026-12-05T00:30:00Z'),
    location: { lat: 42.3551, lng: -71.0626 }, // the Modern Theatre
    imageUrl: null,
    ...extra,
  }
}

describe('dropDuplicates', () => {
  it('shows a show on two calendars once, from its host', () => {
    // Real pair: Suffolk's own calendar and Downtown Boston's.
    const events = [
      listing(1, 'downtownboston'),
      listing(2, 'suffolk', { title: 'Subhah Agarwal: Live in Boston! ' }),
    ]
    expect(dropDuplicates(events).map((e) => e.id)).toEqual([2])
  })

  it('keeps the host’s copy where the first copy was, so the order holds', () => {
    const events = [
      listing(1, 'jambase'),
      listing(9, 'mit', { title: 'Something else', location: null }),
      listing(2, 'emersontheatres'),
    ]
    expect(dropDuplicates(events).map((e) => e.id)).toEqual([2, 9])
  })

  it('prefers the copy with a photo when both are hosts', () => {
    // Real pair: BLO's opera night, also on the library's calendar.
    const opera = {
      title: 'Opera Night at the BPL | Songs of Light',
      start: new Date('2026-12-07T23:00:00Z'),
      location: { lat: 42.3493, lng: -71.0782 },
    }
    const events = [
      listing(1, 'blo', opera),
      listing(2, 'bpl', { ...opera, imageUrl: 'https://example.com/a.jpg' }),
    ]
    expect(dropDuplicates(events).map((e) => e.id)).toEqual([2])
  })

  it('leaves alone events that only look alike', () => {
    const open = { title: 'Open mic' }
    expect(
      isSameEvent(
        listing(1, 'bu', open),
        listing(2, 'mit', {
          ...open,
          location: { lat: 42.3601, lng: -71.0942 }, // across the river
        }),
      ),
    ).toBe(false)
    expect(
      isSameEvent(
        listing(1, 'bu', open),
        listing(2, 'mit', { ...open, start: new Date('2026-12-05T01:30:00Z') }),
      ),
    ).toBe(false)
    // Without a pin there's no telling where it is.
    expect(
      isSameEvent(listing(1, 'bu'), listing(2, 'mit', { location: null })),
    ).toBe(false)
    // One source never lists the same event twice: these are two showings.
    expect(isSameEvent(listing(1, 'nec'), listing(2, 'nec'))).toBe(false)
  })

  it('starts within 15 minutes counts as the same', () => {
    const later = new Date('2026-12-05T00:40:00Z')
    expect(
      isSameEvent(listing(1, 'jambase'), listing(2, 'nec', { start: later })),
    ).toBe(true)
  })
})
