import { Link } from 'react-router'
import { timeRange } from '../lib/dates'
import { actualEnd, actualStart } from '../lib/schedule'
import AlertChip from './AlertChip'
import LineBadge from './LineBadge'

// A row of a few events on Home, each with a line or two saying why it's
// there ("You like Records", "12 going"). `items` is [{ event, notes }].
// Nothing shows without items.
export default function EventPicks({ id, title, intro, items }) {
  if (items.length === 0) return null

  return (
    <section aria-labelledby={id} className="pb-10">
      <h2 id={id} className="text-title font-bold">
        {title}
      </h2>
      <p className="mt-1 text-[15px]">{intro}</p>

      <ul className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {items.map(({ event, notes }) => (
          <li
            key={event.id}
            className="grid content-start justify-items-start gap-1 border-t-2 border-ink pt-3"
          >
            <p className="text-sm font-bold">{event.niche}</p>
            <Link
              to={`/events/${event.id}`}
              className="text-lg leading-snug font-bold [overflow-wrap:anywhere] hover:underline"
            >
              {event.title}
            </Link>
            <p className="text-[15px]">
              {timeRange(actualStart(event), actualEnd(event))}
            </p>
            <p className="flex flex-wrap items-center gap-2 text-[15px]">
              <LineBadge line={event.line} />
              {event.stop}
            </p>
            {event.change && <AlertChip change={event.change} />}
            <ul className="mt-1 grid gap-0.5 text-sm font-bold">
              {notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  )
}
