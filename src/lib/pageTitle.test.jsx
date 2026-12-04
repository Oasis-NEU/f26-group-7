import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { usePageTitle, useUnreadInTitle } from './pageTitle'

function Page({ title, unread = 0 }) {
  usePageTitle(title)
  useUnreadInTitle(unread)
  return null
}

describe('the tab title', () => {
  it('names the page, then Espial', () => {
    const { rerender } = render(<Page title="Explore" />)
    expect(document.title).toBe('Explore · Espial')
    rerender(<Page title="Jazz night" />)
    expect(document.title).toBe('Jazz night · Espial')
    rerender(<Page title={null} />)
    expect(document.title).toBe('Espial')
  })

  it('starts with how many things are unread', () => {
    const { rerender, unmount } = render(<Page title="Explore" unread={3} />)
    expect(document.title).toBe('(3) Explore · Espial')
    rerender(<Page title="Explore" unread={120} />)
    expect(document.title).toBe('(99+) Explore · Espial')
    unmount()
    expect(document.title).toBe('Explore · Espial')
  })
})
