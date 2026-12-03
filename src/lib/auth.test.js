import { describe, expect, it, vi } from 'vitest'
import { authErrorMessage, deleteMyAccount } from './auth'
import { supabase } from './supabase'

vi.mock('./supabase', () => {
  const remove = vi.fn()
  return {
    supabase: {
      auth: { getUser: vi.fn(), signOut: vi.fn() },
      storage: { from: () => ({ remove }) },
      rpc: vi.fn(),
      remove,
    },
  }
})

describe('authErrorMessage', () => {
  it('rewrites the errors people actually see', () => {
    expect(authErrorMessage({ message: 'Invalid login credentials' })).toBe(
      'That email and password don’t match.',
    )
    expect(authErrorMessage({ message: 'User already registered' })).toMatch(
      /already an account/,
    )
    expect(authErrorMessage({ message: 'Email not confirmed' })).toMatch(
      /confirm your account/,
    )
    expect(authErrorMessage({ status: 429, message: 'whatever' })).toMatch(
      /Too many tries/,
    )
  })

  it('passes password rules through, since they are already readable', () => {
    const message = 'Password should be at least 8 characters.'
    expect(authErrorMessage({ message })).toBe(message)
  })

  it('falls back to a general message', () => {
    expect(authErrorMessage({ message: 'socket hang up' })).toBe(
      'Something went wrong. Try again.',
    )
    expect(authErrorMessage(undefined)).toBe('Something went wrong. Try again.')
  })
})

describe('deleteMyAccount', () => {
  function setUp({ photo = { error: null }, rpc = { error: null } } = {}) {
    vi.clearAllMocks()
    supabase.auth.getUser.mockResolvedValue({ data: { user: { id: 'me' } } })
    supabase.remove.mockResolvedValue(photo)
    supabase.rpc.mockResolvedValue(rpc)
    supabase.auth.signOut.mockResolvedValue({ error: null })
  }

  it('removes your photo, deletes the account, then logs out here', async () => {
    setUp()
    await deleteMyAccount()
    expect(supabase.remove).toHaveBeenCalledWith(['me/avatar'])
    expect(supabase.rpc).toHaveBeenCalledWith('delete_my_account')
    expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
  })

  it('carries on when there’s no photo to remove', async () => {
    setUp({ photo: { error: { message: 'Object not found' } } })
    await deleteMyAccount()
    expect(supabase.rpc).toHaveBeenCalledWith('delete_my_account')
  })

  it('stays logged in, with a plain message, if the account isn’t deleted', async () => {
    setUp({ rpc: { error: { message: 'permission denied for table users' } } })
    await expect(deleteMyAccount()).rejects.toThrow(
      'Your account wasn’t deleted. Try again.',
    )
    expect(supabase.auth.signOut).not.toHaveBeenCalled()
  })
})
