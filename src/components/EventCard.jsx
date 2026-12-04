import { Link } from 'react-router'
import { dateChip } from '../lib/rails'
import AlertChip from './AlertChip'
import EventImage from './EventImage'
import LineBadge from './LineBadge'

// One event as a photo card, for Home's rows. The whole card is a link
// (the title's link stretches over it). `notes` are short lines under it:
// "12 going", "You like Records", "Ben is going".
export default function EventCard({ event, notes = [], now = new Date() }) {
  return (
    <article className="group relative flex h-full flex-col">
      {/* On hover the photo lifts off a cream "shadow" behind it. */}
      <div className="relative aspect-4/3 overflow-hidden border-2 border-ink bg-rule-light shadow-[0_0_0_0_var(--color-ink)] transition-[translate,box-shadow] duration-200 group-hover:-translate-x-1 group-hover:-translate-y-1 group-hover:shadow-[6px_6px_0_0_var(--color-ink)] motion-reduce:transition-none motion-reduce:group-hover:translate-x-0 motion-reduce:group-hover:translate-y-0">
        <div className="h-full w-full transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100">
          <EventImage event={event} />
        </div>
        <p className="absolute top-2 left-2 bg-alert px-2 py-0.5 text-xs font-extrabold tracking-wide text-coal uppercase">
          {event.onView ? 'On view' : dateChip(event, now)}
        </p>
        {(event.isFree || event.adultsOnly) && (
          <p className="absolute top-2 right-2 flex gap-1">
            {event.isFree && (
              <span className="bg-ink px-2 py-0.5 text-xs font-extrabold text-on-ink uppercase">
                Free
              </span>
            )}
            {event.adultsOnly && (
              <span className="bg-coal px-2 py-0.5 text-xs font-extrabold text-white">
                21+
              </span>
            )}
          </p>
        )}
      </div>
      <p className="mt-2 text-xs font-bold tracking-wide uppercase">
        {event.niche}
      </p>
      <h3 className="mt-0.5 line-clamp-2 text-lg leading-snug font-bold [overflow-wrap:anywhere]">
        <Link
          to={`/events/${event.id}`}
          className="group-hover:underline after:absolute after:inset-0"
        >
          {event.title}
        </Link>
      </h3>
      <p className="mt-1 flex items-center gap-2 text-sm">
        <LineBadge line={event.line} />
        <span className="truncate">{event.stop}</span>
      </p>
      {event.change && <AlertChip change={event.change} />}
      {notes.length > 0 && (
        <ul className="mt-1.5 grid gap-0.5 text-sm font-bold">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
    </article>
  )
}
