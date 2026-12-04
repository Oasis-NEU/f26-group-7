import { Link, useLocation } from 'react-router'
import { dateChip } from '../lib/rails'
import { actualVenue } from '../lib/schedule'
import { useAuth } from '../lib/useAuth'
import AlertChip from './AlertChip'
import EventImage from './EventImage'
import LineBadge from './LineBadge'
import RsvpButtons from './RsvpButtons'
import { ButtonLink } from './ui/Button'

// The one big event at the top of Home: its photo, when and where, why
// it's here ("Featured", "Recommended for you"...) and Going / Save.
// `pick` comes from pickSpotlight(): { event, label, notes }.
export default function Spotlight({ pick, now = new Date() }) {
  const { user } = useAuth()
  const location = useLocation()
  if (!pick) return null
  const { event, label, notes } = pick

  return (
    <section
      aria-labelledby="spotlight"
      className="grid overflow-hidden border-2 border-ink md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]"
    >
      <Link
        to={`/events/${event.id}`}
        tabIndex={-1}
        aria-hidden="true"
        className="relative block aspect-16/10 overflow-hidden md:aspect-auto md:min-h-80"
      >
        <EventImage event={event} size="hero" eager />
      </Link>
      <div className="flex flex-col gap-3 p-5 md:p-7">
        <p className="self-start bg-alert px-2 py-0.5 text-xs font-extrabold tracking-wide text-coal uppercase">
          {label}
        </p>
        <p className="text-sm font-bold tracking-wide uppercase">
          {event.niche} · {dateChip(event, now)}
        </p>
        <h2
          id="spotlight"
          className="text-3xl leading-[1.05] font-extrabold tracking-tight text-balance [overflow-wrap:anywhere] md:text-4xl"
        >
          <Link to={`/events/${event.id}`} className="hover:underline">
            {event.title}
          </Link>
        </h2>
        <p className="flex flex-wrap items-center gap-2 text-[15px]">
          <LineBadge line={event.line} />
          {event.stop}
          {event.walkMinutes ? `, ${event.walkMinutes} min walk` : ''}
          {actualVenue(event) && (
            // Just the place's name: some calendars put the whole address
            // in it, a line at a time.
            <span className="text-muted">
              · {actualVenue(event).split('\n')[0].trim()}
            </span>
          )}
        </p>
        {event.change && <AlertChip change={event.change} />}
        {notes.length > 0 && (
          <ul className="grid gap-0.5 text-[15px] font-bold">
            {notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        )}
        <div className="mt-auto pt-2">
          {user ? (
            <RsvpButtons eventId={event.id} />
          ) : (
            <ButtonLink to="/signup" state={{ from: location.pathname }}>
              Sign up to save it and see who’s going
            </ButtonLink>
          )}
        </div>
      </div>
    </section>
  )
}
