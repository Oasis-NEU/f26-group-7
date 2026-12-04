import { useId, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { BOSTON, bostonParts, formatTime, isSameDay } from '../lib/dates'
import { actualStart, actualVenue } from '../lib/schedule'
import { useAuth } from '../lib/useAuth'
import AlertChip from './AlertChip'
import EventImage from './EventImage'
import LineBadge from './LineBadge'
import RsvpButtons from './RsvpButtons'
import { ButtonLink } from './ui/Button'

// The big date on the ticket: "FRI" / "DEC 5" / "8 PM", or "TONIGHT".
function DateBlock({ event, now }) {
  const start = actualStart(event)
  const today = isSameDay(start, now)
  const top = today
    ? bostonParts(start).hour >= 17
      ? 'Tonight'
      : 'Today'
    : start.toLocaleDateString('en-US', { weekday: 'short', timeZone: BOSTON })
  return (
    <p className="grid w-24 shrink-0 content-start border-2 border-ink text-center leading-none">
      <span className="bg-ink py-1.5 text-xs font-extrabold tracking-widest text-on-ink uppercase">
        {top}
      </span>
      <span className="pt-2 text-sm font-bold uppercase">
        {start.toLocaleDateString('en-US', {
          month: 'short',
          timeZone: BOSTON,
        })}
      </span>
      <span className="text-4xl font-extrabold tracking-tight">
        {bostonParts(start).day}
      </span>
      <span className="pt-1 pb-2 text-sm font-bold">{formatTime(start)}</span>
    </p>
  )
}

// One pick: the photo, and its details on a cream ticket.
function Slide({ pick, now, titleId, position }) {
  const { user } = useAuth()
  const location = useLocation()
  const { event, label, notes } = pick
  const venue = actualVenue(event)?.split('\n')[0].trim()

  return (
    <div
      role="group"
      aria-roledescription="slide"
      aria-labelledby={titleId}
      aria-describedby={position.id}
      className="grid overflow-hidden border-2 border-ink md:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]"
    >
      <Link
        to={`/events/${event.id}`}
        tabIndex={-1}
        aria-hidden="true"
        className="relative block aspect-16/10 overflow-hidden md:aspect-auto md:min-h-96"
      >
        <EventImage event={event} size="hero" eager />
      </Link>

      {/* The ticket: cream, with a perforated edge and notches where it
          meets the photo. */}
      <div className="surface-cream relative flex flex-col gap-4 p-5 md:border-l-4 md:border-dashed md:border-l-stage md:p-7">
        <span
          aria-hidden="true"
          className="absolute -top-3 -left-3 hidden size-6 rounded-full bg-stage md:block"
        />
        <span
          aria-hidden="true"
          className="absolute -bottom-3 -left-3 hidden size-6 rounded-full bg-stage md:block"
        />
        <div className="flex items-start gap-4">
          <DateBlock event={event} now={now} />
          <div className="min-w-0">
            <p className="inline-block bg-alert px-2 py-0.5 text-xs font-extrabold tracking-wide text-coal uppercase">
              {label}
            </p>
            <p className="mt-2 text-sm font-extrabold tracking-wide uppercase">
              {event.niche}
            </p>
            <h2
              id={titleId}
              className="mt-1 line-clamp-4 text-2xl leading-[1.05] font-extrabold tracking-tight text-balance [overflow-wrap:anywhere] md:text-3xl"
            >
              <Link to={`/events/${event.id}`} className="hover:underline">
                {event.title}
              </Link>
            </h2>
          </div>
        </div>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px]">
          <LineBadge line={event.line} />
          <span className="font-bold">{event.stop}</span>
          {event.walkMinutes ? (
            <span>· {event.walkMinutes} min walk</span>
          ) : null}
          {venue && <span className="text-muted">· {venue}</span>}
        </p>
        {event.change && <AlertChip change={event.change} />}
        {notes.length > 0 && (
          <ul className="grid gap-0.5 text-[15px] font-bold">
            {notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        )}
        <div className="mt-auto pt-1">
          {user ? (
            <RsvpButtons eventId={event.id} />
          ) : (
            <ButtonLink to="/signup" state={{ from: location.pathname }}>
              Sign up to save it and see who’s going
            </ButtonLink>
          )}
        </div>
        <p id={position.id} className="sr-only">
          {position.text}
        </p>
      </div>
    </div>
  )
}

// The top of Home: a few big picks, one at a time, with arrows, dots and
// swiping (phones). It never moves by itself. `picks` comes from
// pickSpotlights(): [{ event, label, notes }].
export default function Spotlight({ picks, now = new Date() }) {
  const [index, setIndex] = useState(0)
  const titleId = useId()
  const positionId = useId()
  const touch = useRef(null)
  if (picks.length === 0) return null

  const current = Math.min(index, picks.length - 1)
  const go = (next) => setIndex((next + picks.length) % picks.length)

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Spotlight"
      onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touch.current === null) return
        const moved = e.changedTouches[0].clientX - touch.current
        touch.current = null
        if (Math.abs(moved) > 50) go(current + (moved < 0 ? 1 : -1))
      }}
    >
      {/* key: a new pick fades in (unless the visitor asks for less motion). */}
      <div
        key={picks[current].event.id}
        className="motion-safe:animate-[fade-in_300ms_ease-out]"
      >
        <Slide
          pick={picks[current]}
          now={now}
          titleId={titleId}
          position={{
            id: positionId,
            text: `Pick ${current + 1} of ${picks.length}`,
          }}
        />
      </div>

      {picks.length > 1 && (
        <div className="mt-3 flex items-center justify-between gap-4">
          <div className="flex gap-2">
            {picks.map((pick, i) => (
              <button
                key={pick.event.id}
                type="button"
                aria-label={`Show pick ${i + 1} of ${picks.length}: ${pick.event.title}`}
                aria-current={i === current || undefined}
                onClick={() => go(i)}
                className={`h-3 border-2 border-ink transition-all motion-reduce:transition-none ${
                  i === current ? 'w-8 bg-ink' : 'w-3'
                }`}
              />
            ))}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              aria-label="Previous pick"
              onClick={() => go(current - 1)}
              className="grid size-10 place-items-center border-2 border-ink text-xl font-bold hover:bg-ink hover:text-on-ink"
            >
              <span aria-hidden="true">←</span>
            </button>
            <button
              type="button"
              aria-label="Next pick"
              onClick={() => go(current + 1)}
              className="grid size-10 place-items-center border-2 border-ink text-xl font-bold hover:bg-ink hover:text-on-ink"
            >
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>
      )}
      {/* Says which pick is showing after it changes, for screen readers. */}
      <p aria-live="polite" className="sr-only">
        {picks.length > 1 &&
          `Showing pick ${current + 1} of ${picks.length}: ${picks[current].event.title}`}
      </p>
    </section>
  )
}
