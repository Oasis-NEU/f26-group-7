import { describe, expect, it } from 'vitest'
import { errorText } from './errors'

describe('errorText', () => {
  it('passes on messages written for people', () => {
    expect(
      errorText({
        code: 'ES429',
        message: 'Slow down: that’s more than 20 messages in a minute.',
      }),
    ).toBe('Slow down: that’s more than 20 messages in a minute.')
    expect(
      errorText(new Error('There’s already a request between you two.')),
    ).toBe('There’s already a request between you two.')
  })

  it('hides technical ones behind the fallback', () => {
    const fallback = 'That didn’t send. Try again.'
    for (const message of [
      'new row violates row-level security policy for table "messages"',
      'duplicate key value violates unique constraint "rsvps_pkey"',
      'TypeError: Failed to fetch',
      'JWT expired',
      '',
    ]) {
      expect(errorText({ message }, fallback)).toBe(fallback)
    }
  })

  it('says nothing when nothing went wrong', () => {
    expect(errorText(null)).toBeNull()
  })
})
