import { describe, expect, it } from 'vitest'
import { sourceLinkText } from './sources'

describe('sourceLinkText', () => {
  it('names the site an event came from', () => {
    expect(sourceLinkText('ticketmaster')).toBe('View on Ticketmaster')
    expect(sourceLinkText('northeastern')).toBe(
      'View on Northeastern’s calendar',
    )
  })

  it('says when the link goes to tickets', () => {
    expect(sourceLinkText('jambase')).toBe('Get tickets (via JamBase)')
    expect(sourceLinkText('bpl')).toBe('View on the Boston Public Library')
  })

  it('has a general label for other sources', () => {
    expect(sourceLinkText('seed')).toBe('View the original listing')
  })
})
