import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { AuthContext } from '../lib/useAuth'
import SuspendedNotice from './SuspendedNotice'

function show(profile) {
  render(
    <AuthContext.Provider value={{ loading: false, user: { id: 'me' }, profile }}>
      <MemoryRouter>
        <SuspendedNotice />
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

describe('SuspendedNotice', () => {
  it('tells a suspended person what they can’t do', () => {
    show({ id: 'me', bannedAt: new Date() })
    expect(screen.getByRole('status')).toHaveTextContent(
      'Your account is suspended',
    )
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute(
      'href',
      '/settings',
    )
  })

  it('shows nothing to everyone else', () => {
    show({ id: 'me', bannedAt: null })
    expect(screen.queryByRole('status')).toBeNull()
  })
})
