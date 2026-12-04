import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { deleteMyAccount, setNewPassword } from '../lib/auth'
import { fetchMyBlocks, unblockPerson } from '../lib/blocks'
import { updateMyProfile, uploadAvatar, isUsernameTaken } from '../lib/profiles'
import { AuthContext } from '../lib/useAuth'
import Settings from './Settings'

vi.mock('../lib/supabase', () => ({ supabase: {} }))
vi.mock('../lib/auth', () => ({
  logOut: vi.fn(),
  deleteMyAccount: vi.fn(() => Promise.resolve()),
  setNewPassword: vi.fn(() => Promise.resolve()),
}))
vi.mock('../lib/blocks', () => ({
  fetchMyBlocks: vi.fn(),
  blockPerson: vi.fn(),
  unblockPerson: vi.fn(() => Promise.resolve()),
}))

// Fake the profile functions that talk to Supabase; keep the real photo
// check.
vi.mock('../lib/profiles', async (importOriginal) => ({
  ...(await importOriginal()),
  isUsernameTaken: vi.fn(),
  updateMyProfile: vi.fn(),
  uploadAvatar: vi.fn(),
  removeAvatar: vi.fn(),
}))

const auth = {
  loading: false,
  user: { id: 'user-1', email: 'jordan@example.com' },
  profile: {
    id: 'user-1',
    username: 'jordan',
    displayName: 'Jordan Lee',
    avatarUrl: null,
    bio: null,
    school: 'Northeastern',
    favoriteNiches: ['Records'],
    homeStop: 'Symphony',
    privacy: 'friends',
    onboardedAt: new Date(),
  },
  refreshProfile: vi.fn(),
}

function renderSettings() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={auth}>
        <MemoryRouter>
          <Settings />
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
}

function type(label, value) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

beforeEach(() => {
  vi.clearAllMocks()
  isUsernameTaken.mockResolvedValue(false)
  updateMyProfile.mockResolvedValue()
  fetchMyBlocks.mockResolvedValue([])
})

describe('Settings', () => {
  it('starts with your current profile', () => {
    renderSettings()
    expect(screen.getByLabelText('Your name')).toHaveValue('Jordan Lee')
    expect(screen.getByLabelText('Username')).toHaveValue('jordan')
    expect(screen.getByLabelText('School')).toHaveValue('Northeastern')
    expect(screen.getByText('jordan@example.com')).toBeVisible()
  })

  it('saves your changes', async () => {
    renderSettings()
    type('Bio', '  Record nerd. ')
    type('Your home T stop', 'Chinatown')
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText('Saved.')).toBeVisible()
    expect(updateMyProfile).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        bio: 'Record nerd.',
        homeStop: 'Chinatown',
        homeNeighborhood: 'Chinatown',
      }),
    )
    expect(auth.refreshProfile).toHaveBeenCalled()
  })

  it('explains a bad username without saving', () => {
    renderSettings()
    type('Username', 'j')
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(screen.getByText(/at least 3 characters/)).toBeVisible()
    expect(updateMyProfile).not.toHaveBeenCalled()
  })

  it('says when a new username is taken', async () => {
    isUsernameTaken.mockResolvedValue(true)
    renderSettings()
    type('Username', 'sam')
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText('That username is taken.')).toBeVisible()
    expect(updateMyProfile).not.toHaveBeenCalled()
  })

  it('refuses photos over 2 MB before uploading', () => {
    renderSettings()
    const photo = new File(['x'], 'big.png', { type: 'image/png' })
    Object.defineProperty(photo, 'size', { value: 3 * 1024 * 1024 })
    fireEvent.change(screen.getByLabelText('Upload a photo'), {
      target: { files: [photo] },
    })

    expect(screen.getByRole('alert')).toHaveTextContent(/2 MB/)
    expect(uploadAvatar).not.toHaveBeenCalled()
  })
})

describe('Blocked people', () => {
  it('says when you haven’t blocked anyone', async () => {
    renderSettings()
    expect(await screen.findByText('You haven’t blocked anyone.')).toBeVisible()
  })

  it('lists them, with Unblock', async () => {
    fetchMyBlocks.mockResolvedValue([
      {
        id: 'dev',
        username: 'sample_dev',
        displayName: 'Dev Shah',
        avatarUrl: null,
      },
    ])
    renderSettings()
    expect(await screen.findByText('@sample_dev')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Unblock' }))
    await waitFor(() =>
      expect(unblockPerson).toHaveBeenCalledWith('user-1', 'dev'),
    )
  })
})

describe('Change password', () => {
  it('opens a form and says when it’s changed', async () => {
    renderSettings()
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }))
    type('New password', 'a-good-long-one')
    type('New password again', 'a-good-long-one')
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }))
    expect(await screen.findByText('Password changed.')).toBeVisible()
    expect(setNewPassword).toHaveBeenCalledWith('a-good-long-one')
  })
})

describe('Delete account', () => {
  it('only deletes once you type your username', async () => {
    renderSettings()
    fireEvent.click(screen.getByRole('button', { name: 'Delete account' }))
    const confirm = screen.getByRole('button', { name: 'Delete my account' })
    expect(confirm).toBeDisabled()
    type('Type your username (jordan) to confirm', 'jordn')
    expect(confirm).toBeDisabled()
    type('Type your username (jordan) to confirm', 'Jordan ')
    expect(confirm).toBeEnabled()
    fireEvent.click(confirm)
    await waitFor(() => expect(deleteMyAccount).toHaveBeenCalled())
  })

  it('says so when it doesn’t work', async () => {
    deleteMyAccount.mockRejectedValueOnce(
      new Error('Your account wasn’t deleted. Try again.'),
    )
    renderSettings()
    fireEvent.click(screen.getByRole('button', { name: 'Delete account' }))
    type('Type your username (jordan) to confirm', 'jordan')
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }))
    expect(
      await screen.findByText('Your account wasn’t deleted. Try again.'),
    ).toBeVisible()
  })
})
