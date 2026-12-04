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

describe('AuthProvider', () => {
  it('opens Choose a new password when a reset link lands anywhere', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider>
          <Routes>
            <Route path="/" element={<h1>Home</h1>} />
            <Route path="/new-password" element={<h1>Choose a new password</h1>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    )
    announce('PASSWORD_RECOVERY', { user: { id: 'me' } })
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: 'Choose a new password' }),
      ).toBeVisible(),
    )
  })
})
