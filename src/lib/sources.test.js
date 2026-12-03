import { describe, expect, it } from 'vitest'
import { sourceLinkText } from './sources'

describe('sourceLinkText', () => {
  it('names the site an event came from', () => {
    expect(sourceLinkText('ticketmaster')).toBe('View on Ticketmaster')
    expect(sourceLinkText('northeastern')).toBe(
      'View on Northeastern’s calendar',
    )
  })

  it('has a general label for other sources', () => {
    expect(sourceLinkText('seed')).toBe('View the original listing')
  })
})
