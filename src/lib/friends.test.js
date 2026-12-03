import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanSearch,
  connection,
  removeFriendship,
  searchPeople,
  sendRequest,
  suggestionReason,
  toPerson,
} from './friends'
import { supabase } from './supabase'

// A pretend Supabase: each test says what a request returns, and the
// calls are recorded.
vi.mock('./supabase', () => ({ supabase: { from: vi.fn(), rpc: vi.fn() } }))

function respondWith(result) {
  const calls = []
  const chain = new Proxy(
    {},
    {
      get(_target, name) {
        if (name === 'then') {
          return (resolve) => resolve(result)
        }
        return (...args) => {
          calls.push([name, ...args])
          return chain
        }
      },
    },
  )
  supabase.from.mockReturnValue(chain)
  return calls
}

beforeEach(() => vi.clearAllMocks())

const ME = 'me'
const row = (requester, addressee, status) => ({
  requester_id: requester,
  addressee_id: addressee,
  status,
})

describe('connection', () => {
  const friendships = [
    row(ME, 'ana', 'accepted'),
    row('ben', ME, 'accepted'),
    row(ME, 'cleo', 'pending'),
    row('dev', ME, 'pending'),
  ]

  it('knows friends, whichever of you asked', () => {
    expect(connection(friendships, ME, 'ana')).toBe('friends')
    expect(connection(friendships, ME, 'ben')).toBe('friends')
  })

  it('knows who asked whom', () => {
    expect(connection(friendships, ME, 'cleo')).toBe('sent')
    expect(connection(friendships, ME, 'dev')).toBe('received')
  })

  it('is none for anyone else', () => {
    expect(connection(friendships, ME, 'eve')).toBe('none')
    expect(connection(friendships, ME, ME)).toBe('none')
  })
})

describe('cleanSearch', () => {
  it('keeps letters, numbers, spaces and underscores', () => {
    expect(cleanSearch('  Ana  Reyes ')).toBe('Ana Reyes')
    expect(cleanSearch('sample_ben2')).toBe('sample_ben2')
    expect(cleanSearch('Zoë')).toBe('Zoë')
  })

  it('drops anything that could change the search', () => {
    expect(cleanSearch('a,b),or(c.eq.1*%')).toBe('a b or c eq 1')
  })

  it('stops at 40 characters', () => {
    expect(cleanSearch('x'.repeat(60))).toHaveLength(40)
  })
})

describe('suggestionReason', () => {
  const person = toPerson({ id: 'ana', username: 'ana', school: 'MassArt' })

  it('gives the strongest reason', () => {
    expect(
      suggestionReason({
        person,
        mutualFriends: 2,
        sharedEvents: 1,
        sameSchool: true,
      }),
    ).toBe('2 friends in common')
    expect(
      suggestionReason({
        person,
        mutualFriends: 1,
        sharedEvents: 0,
        sameSchool: false,
      }),
    ).toBe('1 friend in common')
    expect(
      suggestionReason({
        person,
        mutualFriends: 0,
        sharedEvents: 3,
        sameSchool: true,
      }),
    ).toBe('Going to 3 of the same events')
    expect(
      suggestionReason({
        person,
        mutualFriends: 0,
        sharedEvents: 0,
        sameSchool: true,
      }),
    ).toBe('Also at MassArt')
  })
})

describe('toPerson', () => {
  it('turns a profile row into the shape pages use', () => {
    expect(
      toPerson({
        id: '1',
        username: 'ana',
        display_name: 'Ana Reyes',
        avatar_url: null,
        bio: null,
        school: 'MassArt',
        favorite_niches: null,
      }),
    ).toEqual({
      id: '1',
      username: 'ana',
      displayName: 'Ana Reyes',
      avatarUrl: null,
      bio: null,
      school: 'MassArt',
      favoriteNiches: [],
    })
  })
})

describe('sendRequest', () => {
  it('asks as you', async () => {
    const calls = respondWith({ error: null })
    await sendRequest(ME, 'ana')
    expect(supabase.from).toHaveBeenCalledWith('friendships')
    expect(calls).toContainEqual([
      'insert',
      { requester_id: ME, addressee_id: 'ana' },
    ])
  })

  it('explains when one of you already asked', async () => {
    respondWith({ error: { code: '23505' } })
    await expect(sendRequest(ME, 'ana')).rejects.toThrow(
      'There’s already a request between you two.',
    )
  })
})

describe('removeFriendship', () => {
  it('deletes the request between you, whichever of you sent it', async () => {
    const calls = respondWith({ error: null })
    await removeFriendship(ME, 'ana')
    expect(calls).toContainEqual(['delete'])
    expect(calls).toContainEqual([
      'or',
      'and(requester_id.eq.me,addressee_id.eq.ana),and(requester_id.eq.ana,addressee_id.eq.me)',
    ])
  })
})

describe('searchPeople', () => {
  // The rules (names at every school, else a school, else everyone; never
  // you or anyone blocked) are in the database's search_people, checked by
  // supabase/check_rules.py. Here: what the site sends it.
  it('sends the cleaned words and the school', async () => {
    supabase.rpc.mockResolvedValue({ data: [], error: null })
    await searchPeople({ text: ' ben%*, ', school: 'Northeastern' })
    expect(supabase.rpc).toHaveBeenCalledWith('search_people', {
      words: 'ben',
      school: 'Northeastern',
    })
  })

  it('returns people in the shape pages use', async () => {
    supabase.rpc.mockResolvedValue({
      data: [
        {
          id: 'eve',
          username: 'eve',
          display_name: 'Eve',
          favorite_niches: null,
        },
      ],
      error: null,
    })
    const [eve] = await searchPeople({ text: '', school: '' })
    expect(eve).toMatchObject({
      id: 'eve',
      displayName: 'Eve',
      favoriteNiches: [],
    })
  })
})

describe('sendRequest when refused', () => {
  it('says so without saying who blocked whom', async () => {
    respondWith({ error: { code: '42501', message: 'row-level security' } })
    await expect(sendRequest(ME, 'ana')).rejects.toThrow(
      'You can’t send this person a request.',
    )
  })
})
