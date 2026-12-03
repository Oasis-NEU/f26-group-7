import { describe, expect, it, vi } from 'vitest'
import { planSummary, pollResults, toPoll } from './plans'

vi.mock('./supabase', () => ({ supabase: {} }))

const person = (id) => ({ id, username: id })

describe('planSummary', () => {
  it('groups members by answer', () => {
    const members = [
      person('ana'),
      person('ben'),
      person('cleo'),
      person('dev'),
    ]
    const summary = planSummary(members, {
      ana: 'in',
      ben: 'maybe',
      cleo: 'out',
      dev: null,
    })
    expect(summary.in.map((p) => p.id)).toEqual(['ana'])
    expect(summary.maybe.map((p) => p.id)).toEqual(['ben'])
    expect(summary.out.map((p) => p.id)).toEqual(['cleo'])
    expect(summary.waiting.map((p) => p.id)).toEqual(['dev'])
  })
})

const poll = toPoll({
  id: 1,
  question: 'Where should we meet?',
  created_by: 'ben',
  closed_at: null,
  options: [
    { id: 12, label: 'Coffee first', position: 2 },
    { id: 11, label: 'At the stop', position: 1 },
    { id: 13, label: 'Inside', position: 3 },
  ],
  votes: [
    { user_id: 'ben', option_id: 11 },
    { user_id: 'dev', option_id: 11 },
    { user_id: 'ana', option_id: 12 },
    { user_id: 'cleo', option_id: null },
  ],
})

describe('toPoll', () => {
  it('orders options and leaves out taken-back votes', () => {
    expect(poll.options.map((o) => o.label)).toEqual([
      'At the stop',
      'Coffee first',
      'Inside',
    ])
    expect(poll.votes).toHaveLength(3)
    expect(poll.voters).toContain('cleo') // still has a vote row to change
    expect(poll.closed).toBe(false)
  })
})

describe('pollResults', () => {
  it('counts votes, marks yours, and finds the top choice', () => {
    const { options, mine, total } = pollResults(poll, 'ana')
    expect(options.map((o) => o.count)).toEqual([2, 1, 0])
    expect(options[0].voters).toEqual(['ben', 'dev'])
    expect(options.map((o) => o.mine)).toEqual([false, true, false])
    expect(options.map((o) => o.leading)).toEqual([true, false, false])
    expect(mine).toBe(12)
    expect(total).toBe(3)
  })

  it('has no top choice before anyone votes, and no choice of yours', () => {
    const empty = { ...poll, votes: [] }
    const { options, mine, total } = pollResults(empty, 'ana')
    expect(options.every((o) => !o.leading)).toBe(true)
    expect(mine).toBeNull()
    expect(total).toBe(0)
  })
})
