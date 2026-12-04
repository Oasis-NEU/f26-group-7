import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import AuthProvider from './AuthProvider'

// The login listener, faked: tests call `announce` as Supabase would.
let announce
vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      onAuthStateChange: (callback) => {
        announce = callback
        return { data: { subscription: { unsubscribe() {} } } }
      },
    },
  },
}))
vi.mock('../lib/profiles', () => ({
  fetchMyProfile: vi.fn(async () => ({ id: 'me', onboardedAt: new Date() })),
}))

function show(path) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<h1>Home</h1>} />
          <Route path="/new-password" element={<h1>Choose a new password</h1>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
}

describe('AuthProvider', () => {
  it('shows a used or expired email link’s page instead of Home', async () => {
    window.location.hash =
      '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'
    show('/')
    expect(
      await screen.findByRole('heading', { name: 'Choose a new password' }),
    ).toBeVisible()
    window.location.hash = ''
  })


  it('opens Choose a new password when a reset link lands anywhere', async () => {
    show('/')
    announce('PASSWORD_RECOVERY', { user: { id: 'me' } })
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: 'Choose a new password' }),
      ).toBeVisible(),
    )
  })
})
