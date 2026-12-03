import { Link } from 'react-router'
import { onViewText } from '../lib/schedule'
import LineBadge from './LineBadge'

// "On view" on Home: exhibitions open during the dates being shown. They
// run for weeks, so they get their own row instead of filling every day
// of the timetable. Nothing shows when there are none.
export default function OnView({ events }) {
  if (events.length === 0) return null

  return (
    <section aria-labelledby="on-view" className="pb-10">
      <h2 id="on-view" className="text-title font-bold">
        On view
      </h2>
      <p className="mt-1 text-[15px]">
        Exhibitions you can drop in on, any day they’re open.
      </p>

      <ul className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {events.map((event) => (
          <li
            key={event.id}
            className="grid content-start justify-items-start gap-1 border-t-2 border-ink pt-3"
          >
            <p className="text-sm font-bold">{event.niche}</p>
            <Link
              to={`/events/${event.id}`}
              className="text-lg leading-snug font-bold hover:underline"
            >
              {event.title}
            </Link>
            <p className="text-[15px]">{onViewText(event)}</p>
            <p className="flex flex-wrap items-center gap-2 text-[15px]">
              <LineBadge line={event.line} />
              {event.stop}
            </p>
          </li>
        ))}
      </ul>
    </section>
  )
}
