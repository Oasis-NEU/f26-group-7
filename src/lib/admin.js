import { EVENT_COLUMNS, toEvent } from './events'
import { fetchPeople } from './friends'
import { supabase } from './supabase'

// The /admin page's data (migration 0015). The database only gives it to
// admins: anyone else gets nothing back, and the actions are refused.

// Posted events waiting for approval, soonest first: [{ event, poster }].
export async function fetchPendingPosts() {
  const { data, error } = await supabase
    .from('events')
    .select(`${EVENT_COLUMNS},submitted_by`)
    .eq('status', 'pending')
    .order('start_at')
  if (error) throw error
  const people = await fetchPeople([
    ...new Set(data.map((row) => row.submitted_by).filter(Boolean)),
  ])
  return data.map((row) => ({
    event: toEvent(row),
    poster: people.find((person) => person.id === row.submitted_by) ?? null,
  }))
}

// `decision` is 'published' (approve) or 'rejected' (turn down).
export async function reviewPost(eventId, decision) {
  const { error } = await supabase.rpc('review_event', {
    event: eventId,
    decision,
  })
  if (error) throw error
}

// One engine run of one source, in the shape pages use.
export function toRun(row) {
  return {
    id: row.id,
    source: row.source,
    startedAt: new Date(row.started_at),
    finishedAt: new Date(row.finished_at),
    dryRun: row.dry_run,
    fetched: row.fetched,
    kept: row.kept,
    added: row.added,
    updated: row.updated,
    changes: row.changes ?? [],
    skipped: row.skipped ?? {},
    error: row.error,
    notSetUp: row.not_set_up,
  }
}

// The latest engine runs, newest first.
export async function fetchEngineRuns(limit = 100) {
  const { data, error } = await supabase
    .from('engine_runs')
    .select('*')
    .order('started_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit)
  if (error) throw error
  return data.map(toRun)
}

// The engine runs twice a day, so a source with no real run in this long
// has missed at least one.
export const STALE_HOURS = 25

// Each source's latest real (not dry) run, and what's wrong with it:
// [{ source, run, warning }], sources by name. `warning` is null when it's
// fine, or "Failed: ..." or "Hasn't run in over a day". A source that's
// waiting for a key isn't a warning: its run says so in `run.notSetUp`.
export function engineHealth(runs, now = new Date()) {
  const latest = new Map()
  for (const run of runs) {
    if (run.dryRun) continue
    const seen = latest.get(run.source)
    if (!seen || run.startedAt > seen.startedAt) latest.set(run.source, run)
  }
  return [...latest.values()]
    .sort((a, b) => a.source.localeCompare(b.source))
    .map((run) => {
      let warning = null
      if (run.error) warning = `Failed: ${run.error}`
      else if (now - run.finishedAt > STALE_HOURS * 3_600_000) {
        warning = 'Hasn’t run in over a day'
      }
      return { source: run.source, run, warning }
    })
}

// One report, in the shape pages use, with the people in it.
export function toReport(row, people) {
  const person = (id) => people.find((p) => p.id === id) ?? null
  return {
    id: row.id,
    kind: row.kind,
    reason: row.reason,
    details: row.details,
    status: row.status,
    createdAt: new Date(row.created_at),
    reporter: person(row.reporter_id),
    person: person(row.person_id),
    event: row.event
      ? { id: row.event.id, title: row.event.title, status: row.event.status }
      : null,
    eventId: row.event_id,
    messageBody: row.message_body,
    // Who sent a reported message (kept even once the message is deleted).
    messageSender: person(row.message_sender_id),
  }
}

// Reports, open ones first, then newest first.
export async function fetchReports() {
  const { data, error } = await supabase
    .from('reports')
    .select(
      'id,kind,reason,details,status,created_at,reporter_id,person_id,event_id,message_body,message_sender_id,event:events(id,title,status)',
    )
    .order('created_at', { ascending: false })
    .limit(100)
  if (error) throw error
  const people = await fetchPeople([
    ...new Set(
      data
        .flatMap((row) => [
          row.reporter_id,
          row.person_id,
          row.message_sender_id,
        ])
        .filter(Boolean),
    ),
  ])
  const reports = data.map((row) => toReport(row, people))
  return [
    ...reports.filter((r) => r.status === 'open'),
    ...reports.filter((r) => r.status !== 'open'),
  ]
}

// `action` (migration 0019):
//   'dismiss'         any report
//   'take_down'       an event: it's turned down and leaves the site
//   'delete_message'  a message: it's deleted
//   'suspend'         a person, or a message's sender (the message is
//                     deleted too): they can't post, message or request
// Every open report about the same thing is closed with it.
export async function handleReport(reportId, action) {
  const { error } = await supabase.rpc('handle_report', {
    report: reportId,
    action,
  })
  if (error) throw error
}
