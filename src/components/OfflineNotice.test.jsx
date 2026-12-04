import { act, render, screen } from '@testing-library/react'

import { afterEach, describe, expect, it, vi } from 'vitest'
import OfflineNotice from './OfflineNotice'

afterEach(() => vi.restoreAllMocks())

function goOnline(online) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online)
  act(() => window.dispatchEvent(new Event(online ? 'online' : 'offline')))
}

describe('OfflineNotice', () => {
  it('says so while offline, and goes when back', () => {
    render(<OfflineNotice />)
    const notice = screen.getByTestId('offline-notice')
    expect(notice).toBeEmptyDOMElement()
    expect(notice).toHaveAttribute('aria-live', 'polite')
    goOnline(false)
    expect(notice).toHaveTextContent('You’re offline')
    goOnline(true)
    expect(notice).toBeEmptyDOMElement()
  })
})
