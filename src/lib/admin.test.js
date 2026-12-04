import { describe, expect, it, vi } from 'vitest'
import { engineHealth, toReport, toRun } from './admin'
import { reasonLabel, toReportRow } from './reports'

// Only the pure helpers are tested here, so no real Supabase connection
// (and no .env) is needed.
vi.mock('./supabase', () => ({ supabase: {} }))

const now = new Date('2026-12-03T20:00:00Z')

function run(id, source, startedAt, extra = {}) {
  return toRun({
    id,
    source,
    started_at: startedAt,
    finished_at: startedAt,
    dry_run: false,
    fetched: 10,
    kept: 8,
    added: 2,
    updated: 6,
    changes: [],
    skipped: {},
    error: null,
    not_set_up: null,
    ...extra,
  })
}

describe('engineHealth', () => {
  it('takes each source’s latest real run, by name', () => {
    const health = engineHealth(
      [
        run(3, 'northeastern', '2026-12-03T19:00:00Z', {
          dry_run: true,
          error: 'x',
        }),
        run(2, 'northeastern', '2026-12-03T12:00:00Z'),
        run(1, 'massart', '2026-12-03T12:00:00Z'),
      ],
      now,
    )
    expect(health.map((h) => [h.source, h.run.id, h.warning])).toEqual([
      ['massart', 1, null],
      ['northeastern', 2, null],
    ])
  })

  it('warns about a failed source', () => {
    const [health] = engineHealth(
      [run(1, 'suffolk', '2026-12-03T19:00:00Z', { error: 'HTTP 500' })],
      now,
    )
    expect(health.warning).toBe('Failed: HTTP 500')
  })

  it('warns when a source hasn’t run in over a day', () => {
    const [health] = engineHealth(
      [run(1, 'suffolk', '2026-12-02T12:00:00Z')],
      now,
    )
    expect(health.warning).toBe('Hasn’t run in over a day')
  })

  it('doesn’t warn about a source waiting for its key', () => {
    const [health] = engineHealth(
      [
        run(1, 'ticketmaster', '2026-12-03T19:00:00Z', {
          not_set_up: 'No key',
        }),
      ],
      now,
    )
    expect(health.warning).toBeNull()
    expect(health.run.notSetUp).toBe('No key')
  })
})

describe('reports', () => {
  it('builds a report row for each kind', () => {
    expect(
      toReportRow(
        { kind: 'event', targetId: 7, reason: 'spam', details: '  ' },
        'me',
      ),
    ).toEqual({
      reporter_id: 'me',
      kind: 'event',
      event_id: 7,
      reason: 'spam',
      details: null,
    })
    expect(
      toReportRow(
        {
          kind: 'message',
          targetId: 3,
          reason: 'harassment',
          details: ' Mean ',
        },
        'me',
      ),
    ).toMatchObject({ message_id: 3, details: 'Mean' })
    expect(
      toReportRow(
        { kind: 'person', targetId: 'dev', reason: 'other', details: '' },
        'me',
      ),
    ).toMatchObject({ person_id: 'dev' })
  })

  it('labels reasons', () => {
    expect(reasonLabel('misleading')).toBe('Wrong or misleading')
  })

  it('reads a report with its people', () => {
    const cleo = { id: 'cleo', username: 'sample_cleo' }
    const report = toReport(
      {
        id: 1,
        kind: 'event',
        reason: 'misleading',
        details: null,
        status: 'open',
        created_at: '2026-12-03T12:00:00Z',
        reporter_id: 'cleo',
        person_id: null,
        event_id: 7,
        message_body: null,
        event: { id: 7, title: 'NU Orchestra', status: 'published' },
      },
      [cleo],
    )
    expect(report).toMatchObject({
      reporter: cleo,
      person: null,
      event: { id: 7, title: 'NU Orchestra', status: 'published' },
    })
  })
})
