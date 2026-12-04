import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  logIn,
  sendPasswordReset,
  setNewPassword,
  signUp,
} from '../lib/auth'
import { isUsernameTaken, updateMyProfile } from '../lib/profiles'
import { AuthContext } from '../lib/useAuth'
import Login from './Login'
import NewPassword from './NewPassword'
import Onboarding from './Onboarding'
import ResetPassword from './ResetPassword'
import Signup from './Signup'
import { axeProblems } from '../test/axe'

// Logging in, signing up and onboarding, with the accounts faked.
vi.mock('../lib/supabase', () => ({ supabase: {} }))
vi.mock('../lib/auth', async (importOriginal) => ({
  ...(await importOriginal()),
  logIn: vi.fn(),
  signUp: vi.fn(),
  sendPasswordReset: vi.fn(),
  setNewPassword: vi.fn(),
}))
vi.mock('../lib/profiles', async (importOriginal) => ({
  ...(await importOriginal()),
  isUsernameTaken: vi.fn(),
  updateMyProfile: vi.fn(),
}))

const type = (label, value) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const press = (name) => fireEvent.click(screen.getByRole('button', { name }))

function show(
  ui,
  { auth = { loading: false, user: null, profile: null }, state } = {},
) {
  render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={[{ pathname: '/page', state }]}>
        <Routes>
          <Route path="page" element={ui} />
          <Route path="/" element={<h1>Home</h1>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

beforeEach(() => vi.clearAllMocks())

describe('Log in', () => {
  it('explains what’s missing without trying', async () => {
    show(<Login />)
    type('Email', 'not an email')
    press('Log in')
    expect(
      await screen.findByText('That doesn’t look like an email address.'),
    ).toBeVisible()
    expect(screen.getByText('Enter your password.')).toBeVisible()
    expect(logIn).not.toHaveBeenCalled()
  })

  it('logs in', async () => {
    logIn.mockResolvedValue()
    show(<Login />)
    type('Email', ' ana@example.com ')
    type('Password', 'correct horse')
    press('Log in')
    await waitFor(() =>
      expect(logIn).toHaveBeenCalledWith({
        // Email boxes trim spaces themselves.
        email: 'ana@example.com',
        password: 'correct horse',
      }),
    )
  })

  it('says when the password is wrong', async () => {
    logIn.mockRejectedValue(new Error('That email and password don’t match.'))
    show(<Login />)
    type('Email', 'ana@example.com')
    type('Password', 'wrong one')
    press('Log in')
    expect(
      await screen.findByText('That email and password don’t match.'),
    ).toBeVisible()
    expect(screen.getByRole('button', { name: 'Log in' })).toBeEnabled()
  })

  it('keeps where you were going when you switch to Sign up', () => {
    show(<Login />, { state: { from: '/friends' } })
    expect(
      screen.getByRole('link', { name: 'Make an account' }),
    ).toHaveAttribute('href', '/signup')
  })
})

describe('Sign up', () => {
  it('checks the name, email and password first', async () => {
    show(<Signup />)
    type('Email', 'ana@example')
    type('Password', 'short')
    press('Sign up')
    expect(
      await screen.findByText('That doesn’t look like an email address.'),
    ).toBeVisible()
    expect(screen.getByText(/Passwords need at least 8/)).toBeVisible()
    expect(signUp).not.toHaveBeenCalled()
  })

  it('asks you to confirm your email when there’s no session yet', async () => {
    signUp.mockResolvedValue({ session: null })
    show(<Signup />)
    type('Your name', 'Ana Reyes')
    type('Email', 'ana@example.com')
    type('Password', 'long enough')
    press('Sign up')
    expect(
      await screen.findByRole('heading', { name: 'Check your email' }),
    ).toBeVisible()
    expect(screen.getByText(/ana@example.com/)).toBeVisible()
  })

  it('says when there’s already an account', async () => {
    signUp.mockRejectedValue(
      new Error('There’s already an account with that email. Try logging in.'),
    )
    show(<Signup />)
    type('Your name', 'Ana Reyes')
    type('Email', 'ana@example.com')
    type('Password', 'long enough')
    press('Sign up')
    expect(await screen.findByText(/already an account/)).toBeVisible()
  })
})

describe('Onboarding', () => {
  const newcomer = {
    loading: false,
    user: { id: 'me' },
    profile: {
      id: 'me',
      displayName: 'Ana Reyes',
      username: null,
      favoriteNiches: [],
      homeStop: null,
      school: null,
      onboardedAt: null,
    },
    refreshProfile: vi.fn(() => Promise.resolve()),
  }

  it('goes through the three steps and saves', async () => {
    isUsernameTaken.mockResolvedValue(false)
    updateMyProfile.mockResolvedValue()
    show(<Onboarding />, { auth: newcomer })

    expect(screen.getByText('Step 1 of 3: Your name')).toBeVisible()
    type('Username', '  Ana_Reyes ')
    press('Next')
    expect(await screen.findByText('Step 2 of 3: What you like')).toBeVisible()
    expect(isUsernameTaken).toHaveBeenCalledWith('ana_reyes', 'me')

    press('Next')
    expect(await screen.findByText(/Pick at least one/)).toBeVisible()
    press('Records')
    press('Next')
    expect(
      await screen.findByText('Step 3 of 3: Where you start'),
    ).toBeVisible()

    type('Your home T stop', 'Symphony')
    press('Finish')
    await waitFor(() =>
      expect(updateMyProfile).toHaveBeenCalledWith(
        'me',
        expect.objectContaining({
          username: 'ana_reyes',
          favoriteNiches: ['Records'],
          homeStop: 'Symphony',
        }),
      ),
    )
    expect(await screen.findByRole('heading', { name: 'Home' })).toBeVisible()
  })

  it('says when a username is taken', async () => {
    isUsernameTaken.mockResolvedValue(true)
    show(<Onboarding />, { auth: newcomer })
    type('Username', 'sample_ben')
    press('Next')
    expect(await screen.findByText('That username is taken.')).toBeVisible()
    expect(screen.getByText('Step 1 of 3: Your name')).toBeVisible()
  })

  it('goes back a step without losing what you picked', async () => {
    isUsernameTaken.mockResolvedValue(false)
    show(<Onboarding />, { auth: newcomer })
    type('Username', 'ana_r')
    press('Next')
    await screen.findByText('Step 2 of 3: What you like')
    press('Back')
    expect(screen.getByLabelText('Username')).toHaveValue('ana_r')
  })

  it('says when saving fails, and lets you try again', async () => {
    isUsernameTaken.mockResolvedValue(false)
    updateMyProfile.mockRejectedValue(new Error('Failed to fetch'))
    show(<Onboarding />, { auth: newcomer })
    type('Username', 'ana_r')
    press('Next')
    await screen.findByText('Step 2 of 3: What you like')
    press('Film')
    press('Next')
    await screen.findByText('Step 3 of 3: Where you start')
    press('Finish')
    expect(
      await screen.findByText('Your profile didn’t save. Try again.'),
    ).toBeVisible()
    expect(screen.getByRole('button', { name: 'Finish' })).toBeEnabled()
  })

  it('sends you home if you’ve already finished', () => {
    show(<Onboarding />, {
      auth: {
        ...newcomer,
        profile: { ...newcomer.profile, onboardedAt: new Date() },
      },
    })
    expect(screen.getByRole('heading', { name: 'Home' })).toBeVisible()
  })
})

describe('Forgot your password', () => {
  it('is linked from Log in', () => {
    show(<Login />)
    expect(
      screen.getByRole('link', { name: 'Forgot your password?' }),
    ).toHaveAttribute('href', '/reset-password')
  })

  it('emails a link, without saying whether the account exists', async () => {
    sendPasswordReset.mockResolvedValue()
    show(<ResetPassword />)
    type('Email', ' jo@example.com ')
    press('Send the link')
    expect(await screen.findByRole('status')).toHaveTextContent(
      'If there’s an Espial account for jo@example.com, we’ve sent it a link',
    )
    expect(sendPasswordReset).toHaveBeenCalledWith('jo@example.com')
    expect(await axeProblems()).toEqual([])
  })

  it('checks the email first', async () => {
    show(<ResetPassword />)
    type('Email', 'nope')
    press('Send the link')
    expect(
      await screen.findByText('That doesn’t look like an email address.'),
    ).toBeVisible()
    expect(sendPasswordReset).not.toHaveBeenCalled()
  })

  const LINKED = { loading: false, user: { id: 'me' }, profile: null }

  it('lets the emailed link choose a new password', async () => {
    setNewPassword.mockResolvedValue()
    show(<NewPassword />, { auth: LINKED })
    type('New password', 'short')
    type('New password again', 'different')
    press('Save password')
    expect(
      await screen.findByText('Passwords need at least 8 characters.'),
    ).toBeVisible()
    expect(screen.getByText('The two passwords don’t match.')).toBeVisible()
    expect(setNewPassword).not.toHaveBeenCalled()

    type('New password', 'a-good-long-one')
    type('New password again', 'a-good-long-one')
    press('Save password')
    expect(
      await screen.findByRole('heading', { name: 'Password changed' }),
    ).toBeVisible()
    expect(setNewPassword).toHaveBeenCalledWith('a-good-long-one')
  })

  it('says when the link didn’t work, and offers a new one', () => {
    show(<NewPassword />)
    expect(
      screen.getByRole('heading', { name: 'That link didn’t work' }),
    ).toBeVisible()
    expect(
      screen.getByRole('link', { name: 'Send a new link' }),
    ).toHaveAttribute('href', '/reset-password')
  })
})
