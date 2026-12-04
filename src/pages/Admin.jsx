import { useState } from 'react'
import { Link } from 'react-router'
import LineBadge from '../components/LineBadge'
import { Button } from '../components/ui/Button'
import FormError from '../components/ui/FormError'
import Modal from '../components/ui/Modal'
import { engineHealth } from '../lib/admin'
import { formatTime, shortDate, timeRange } from '../lib/dates'
import { priceText } from '../lib/prices'
import { reasonLabel } from '../lib/reports'
import { isOver } from '../lib/schedule'
import {
  useEngineRuns,
  useHandleReport,
  usePendingPosts,
  useReports,
  useReview,
} from '../lib/useAdmin'
import { useAuth } from '../lib/useAuth'
import NotFound from './NotFound'
import { usePageTitle } from '../lib/pageTitle'

const when = (date) => `${shortDate(date)}, ${formatTime(date)}`
const handle = (person) => (person ? `@${person.username}` : 'someone who left')

function Section({ title, count, children }) {
  return (
    <section className="border-t-[6px] border-ink pt-6 pb-12">
      <h2 className="mb-5 text-title font-extrabold">
        {title}
        {count > 0 && <span className="ml-2 text-muted">({count})</span>}
      </h2>
      {children}
    </section>
  )
}

// What a query shows while it isn't ready: loading, or an error.
function NotReady({ query, what }) {
  if (query.isPending) return <p>Loading {what}…</p>
  return <p>The {what} didn’t load. Try refreshing.</p>
}

// ── Waiting for approval ───────────────────────────────────────────────

function Pending() {
  const posts = usePendingPosts()
  const review = useReview()

  let body
  if (!posts.data) body = <NotReady query={posts} what="posts" />
  else if (posts.data.length === 0)
    body = <p>Nothing waiting. All caught up.</p>
  else {
    body = (
      <ul className="grid gap-6">
        {posts.data.map(({ event, poster }) => (
          <li key={event.id} className="grid gap-2 border-2 border-ink p-4">
            <p className="text-sm font-bold">{event.niche}</p>
            <Link
              to={`/events/${event.id}`}
              className="text-lg font-bold [overflow-wrap:anywhere] underline"
            >
              {event.title}
            </Link>
            <p className="text-[15px]">
              {timeRange(event.start, event.end)}
              {isOver(event, new Date()) && (
                <span className="ml-2 font-bold">Already over</span>
              )}
            </p>
            <p className="flex flex-wrap items-center gap-2 text-[15px]">
              {event.venue} ·
              <LineBadge line={event.line} />
              {event.stop}, {event.walkMinutes} min walk
            </p>
            <p className="text-[15px]">
              {priceText(event.price, event.isFree)}
              {event.adultsOnly && ' · 21+'}
            </p>
            {event.description && (
              <p className="text-[15px] [overflow-wrap:anywhere] whitespace-pre-wrap">
                {event.description}
              </p>
            )}
            <p className="text-sm">
              {poster ? (
                <>
                  Posted by{' '}
                  <Link to={`/u/${poster.username}`} className="underline">
                    {handle(poster)}
                  </Link>
                </>
              ) : (
                // Sample events (seed.sql) have no poster.
                'No poster on record'
              )}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button
                disabled={review.isPending}
                onClick={() =>
                  review.mutate({ eventId: event.id, decision: 'published' })
                }
              >
                Approve
              </Button>
              <Button
                variant="outline"
                disabled={review.isPending}
                onClick={() =>
                  review.mutate({ eventId: event.id, decision: 'rejected' })
                }
              >
                Turn down
              </Button>
            </div>
          </li>
        ))}
      </ul>
    )
  }

  return (
    <Section title="Waiting for approval" count={posts.data?.length}>
      <p className="mb-5 text-[15px]">
        Approving publishes the event for everyone. Either way, the poster is
        told.
      </p>
      <FormError>{review.isError && 'That didn’t save. Try again.'}</FormError>
      {body}
    </Section>
  )
}

// ── Engine health ──────────────────────────────────────────────────────

function runSummary(run) {
  if (run.error) return `Failed: ${run.error}`
  if (run.notSetUp) return `Not set up yet: ${run.notSetUp}`
  const changes = run.changes.length
    ? `, ${run.changes.length} changed plans`
    : ''
  return `Fetched ${run.fetched}, kept ${run.kept} (${run.added} new, ${run.updated} already saved)${changes}`
}

function Engine() {
  const runs = useEngineRuns()

  let body
  if (!runs.data) body = <NotReady query={runs} what="engine runs" />
  else if (runs.data.length === 0) {
    body = (
      <p>
        No runs recorded yet. The engine records each run here once migration
        0015 is in (it runs at 7am and 7pm).
      </p>
    )
  } else {
    const health = engineHealth(runs.data)
    const warnings = health.filter((source) => source.warning).length
    body = (
      <>
        <p className="mb-4 font-bold" role="status">
          {health.length === 0
            ? 'Only dry runs so far. Health counts real runs (7am and 7pm).'
            : warnings === 0
              ? 'All sources OK.'
              : `${warnings} ${warnings === 1 ? 'source needs' : 'sources need'} a look.`}
        </p>
        <ul className="grid gap-3" aria-label="Each source’s latest run">
          {health.map(({ source, run, warning }) => (
            <li
              key={source}
              className={`grid gap-1 border-2 p-3 ${warning ? 'border-ink bg-alert text-coal' : 'border-rule-light'}`}
            >
              <p className="font-bold">
                {source}
                <span className="ml-2 font-normal">{when(run.startedAt)}</span>
              </p>
              {warning && <p className="font-bold">{warning}</p>}
              {/* A failure is already the warning. */}
              {!run.error && (
                <p className="text-[15px] [overflow-wrap:anywhere]">
                  {runSummary(run)}
                </p>
              )}
            </li>
          ))}
        </ul>
        <details className="mt-6">
          <summary className="cursor-pointer font-bold">
            The last 20 runs
          </summary>
          <ul className="mt-3 grid gap-2 text-[15px]">
            {runs.data.slice(0, 20).map((run) => (
              <li key={run.id} className="[overflow-wrap:anywhere]">
                <span className="font-bold">{run.source}</span>{' '}
                {when(run.startedAt)}
                {run.dryRun && ' (dry run)'}: {runSummary(run)}
              </li>
            ))}
          </ul>
        </details>
      </>
    )
  }

  return <Section title="Engine health">{body}</Section>
}

// ── Reports ────────────────────────────────────────────────────────────

function ReportTarget({ report }) {
  if (report.kind === 'event') {
    return report.event ? (
      <>
        Event:{' '}
        <Link to={`/events/${report.event.id}`} className="underline">
          {report.event.title}
        </Link>
        {report.event.status === 'rejected' && ' (taken down)'}
      </>
    ) : (
      'An event that’s been deleted'
    )
  }
  if (report.kind === 'person') {
    return report.person ? (
      <>
        Person:{' '}
        <Link to={`/u/${report.person.username}`} className="underline">
          {handle(report.person)}
        </Link>
      </>
    ) : (
      'Someone who’s left'
    )
  }
  return (
    <>
      Message from {handle(report.messageSender)}:{' '}
      <q className="whitespace-pre-wrap">{report.messageBody ?? 'deleted'}</q>
    </>
  )
}

const STATUS = { open: 'Open', dismissed: 'Dismissed', actioned: 'Acted on' }

// "Suspend", with a confirmation saying what it does: suspending can only
// be undone in the Supabase dashboard.
function SuspendButton({ report, who, label, act }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button disabled={act.isPending} onClick={() => setOpen(true)}>
        {label}
      </Button>
      {open && (
        <Modal open onClose={() => setOpen(false)} title={`Suspend ${who}?`}>
          <div className="grid gap-4">
            <ul className="grid list-disc gap-1 pl-5 text-[15px]">
              {report.kind === 'message' && <li>The message is deleted.</li>}
              <li>
                They can still log in, but can’t post events, send messages or
                friend requests, start chats, report, or change their profile.
              </li>
              <li>
                Every open report about this is closed. To undo it, clear
                banned_at on their profile in the Supabase dashboard.
              </li>
            </ul>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={act.isPending}
                onClick={() =>
                  act.mutate(
                    { reportId: report.id, action: 'suspend' },
                    { onSuccess: () => setOpen(false) },
                  )
                }
              >
                Suspend
              </Button>
              <Button variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}

function Reports() {
  const reports = useReports()
  const act = useHandleReport()

  let body
  if (!reports.data) body = <NotReady query={reports} what="reports" />
  else if (reports.data.length === 0) body = <p>No reports.</p>
  else {
    body = (
      <ul className="grid gap-4">
        {reports.data.map((report) => (
          <li
            key={report.id}
            className={`grid gap-1.5 border-2 p-4 ${report.status === 'open' ? 'border-ink' : 'border-rule-light text-muted'}`}
          >
            <p className="font-bold [overflow-wrap:anywhere]">
              <ReportTarget report={report} />
            </p>
            <p className="text-[15px]">
              {reasonLabel(report.reason)} · reported by{' '}
              {handle(report.reporter)}, {when(report.createdAt)} ·{' '}
              {STATUS[report.status]}
            </p>
            {report.details && (
              <p className="text-[15px] [overflow-wrap:anywhere] whitespace-pre-wrap">
                {report.details}
              </p>
            )}
            {report.status === 'open' && (
              <div className="mt-2 flex flex-wrap gap-2">
                {report.kind === 'event' && report.event && (
                  <Button
                    disabled={act.isPending}
                    onClick={() =>
                      act.mutate({ reportId: report.id, action: 'take_down' })
                    }
                  >
                    Take it down
                  </Button>
                )}
                {report.kind === 'message' && report.messageBody && (
                  <Button
                    disabled={act.isPending}
                    onClick={() =>
                      act.mutate({
                        reportId: report.id,
                        action: 'delete_message',
                      })
                    }
                  >
                    Delete message
                  </Button>
                )}
                {report.kind === 'message' && report.messageSender && (
                  <SuspendButton
                    report={report}
                    who={handle(report.messageSender)}
                    label="Delete and suspend sender"
                    act={act}
                  />
                )}
                {report.kind === 'person' && report.person && (
                  <SuspendButton
                    report={report}
                    who={handle(report.person)}
                    label="Suspend account"
                    act={act}
                  />
                )}
                <Button
                  variant="outline"
                  disabled={act.isPending}
                  onClick={() =>
                    act.mutate({ reportId: report.id, action: 'dismiss' })
                  }
                >
                  Dismiss
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    )
  }

  const open = reports.data?.filter((r) => r.status === 'open').length
  return (
    <Section title="Reports" count={open}>
      <p className="mb-5 text-[15px]">
        Taking down an event marks it not approved, so it leaves the site. A
        reported message can be deleted, and its sender or a reported person
        suspended. Acting on a report closes every open report about the same
        thing.
      </p>
      <FormError>{act.isError && 'That didn’t save. Try again.'}</FormError>
      {body}
    </Section>
  )
}

// /admin: for the Espial team. Anyone else gets "Not found" (and the
// database gives them nothing anyway).
export default function Admin() {
  const { profile } = useAuth()
  usePageTitle(profile?.role === 'admin' ? 'Admin' : 'Not found')
  if (profile?.role !== 'admin') return <NotFound />

  return (
    <main className="mx-auto max-w-content px-4 py-12 md:px-10">
      <h1 className="text-display font-extrabold">Admin</h1>
      <div className="mt-10 grid max-w-3xl">
        <Pending />
        <Engine />
        <Reports />
      </div>
    </main>
  )
}
