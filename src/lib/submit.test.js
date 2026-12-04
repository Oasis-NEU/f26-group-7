import { describe, expect, it, vi } from 'vitest'
import { EMPTY_POST, postProblems, postStatus, toEventRow } from './submit'

vi.mock('./supabase', () => ({ supabase: {} }))

const now = new Date(2026, 11, 3, 12, 0)
const good = {
  ...EMPTY_POST,
  title: 'Zine swap',
  niche: 'Books',
  date: '2026-12-10',
  start: '18:00',
  end: '20:00',
  venue: 'Back room',
  stop: 'Symphony',
  walk: '4',
}

describe('postProblems', () => {
  it('finds nothing wrong with a good post', () => {
    expect(postProblems(good, now)).toEqual({})
  })

  it('explains each problem', () => {
    const problems = postProblems(
      {
        ...EMPTY_POST,
        walk: '45',
        free: false,
        priceMin: '20',
        priceMax: '5',
        description: 'x'.repeat(601),
      },
      now,
    )
    expect(problems).toEqual({
      title: 'Give it a name.',
      niche: 'Pick the niche that fits best.',
      description: 'At most 600 characters.',
      start: 'When does it start?',
      venue: 'Where is it?',
      stop: 'Pick the nearest stop.',
      walk: 'Between 1 and 30 minutes.',
      price: 'The top price can’t be below the lowest.',
    })
  })

  it('keeps the venue and address to what the database allows', () => {
    const long = { ...good, venue: 'v'.repeat(121), address: 'a'.repeat(201) }
    expect(postProblems(long, now)).toMatchObject({
      venue: 'At most 120 characters.',
      address: 'At most 200 characters.',
    })
  })

  it('wants it in the future, ending after it starts', () => {
    expect(postProblems({ ...good, date: '2026-12-01' }, now).start).toBe(
      'It has to start in the future.',
    )
    expect(postProblems({ ...good, end: '17:00' }, now).end).toBe(
      'It has to end after it starts (same day).',
    )
  })
})

describe('toEventRow', () => {
  it('makes a pending row, pinned at its stop', () => {
    const row = toEventRow(good, 'me')
    expect(row).toMatchObject({
      title: 'Zine swap',
      niche: 'Books',
      stop: 'Symphony',
      line: 'GL E',
      neighborhood: 'Fenway',
      walk_minutes: 4,
      lat: 42.342687,
      lng: -71.085056,
      price_min: 0,
      price_max: 0,
      is_free: true,
      status: 'pending',
      source: 'user',
      submitted_by: 'me',
    })
    expect(new Date(row.start_at)).toEqual(new Date(2026, 11, 10, 18, 0))
  })

  it('keeps a price range, or a single price', () => {
    expect(
      toEventRow({ ...good, free: false, priceMin: '5', priceMax: '10' }, 'me'),
    ).toMatchObject({ price_min: 5, price_max: 10, is_free: false })
    expect(
      toEventRow({ ...good, free: false, priceMin: '8', priceMax: '' }, 'me'),
    ).toMatchObject({ price_min: 8, price_max: 8 })
  })
})

describe('postStatus', () => {
  it('says where a post stands', () => {
    expect(postStatus('pending')).toBe('Waiting for approval')
    expect(postStatus('published')).toBe('Published')
    expect(postStatus('rejected')).toBe('Not approved')
  })
})
