import { Link } from 'react-router'
import { priceText } from '../lib/prices'
import { dateChip } from '../lib/rails'
import { onViewText } from '../lib/schedule'
import AlertChip from './AlertChip'
import EventImage from './EventImage'
import LineBadge from './LineBadge'

// Explore's list, beside the map: a photo, when, the title (a link to the
// event), the stop and the price. Clicking a row (or its "Map" button)
// marks its pin; the row under the mouse, or with keyboard focus, lights
// its pin up.
//
//   selectedId  the event marked on the map
//   onSelect    called with an event id to mark its pin
//   onHover     called with an event id while a row is pointed at, or null
export default function ExploreList({ events, selectedId, onSelect, onHover }) {
  return (
    <ul className="grid gap-2">
      {events.map((event) => {
        const selected = event.id === selectedId
        return (
          <li
            key={event.id}
            // So the page can find the row, to scroll the list to it.
            data-event-id={event.id}
            aria-current={selected || undefined}
            onMouseEnter={() => onHover(event.id)}
            onMouseLeave={() => onHover(null)}
            onFocus={() => onHover(event.id)}
            onBlur={() => onHover(null)}
            // A click anywhere on the row (but its link) marks the pin; the
            // keyboard uses the "Map" button.
            onClick={(click) => {
              if (!click.target.closest('a, button') && event.location) {
                onSelect(event.id)
              }
            }}
            className={`flex cursor-pointer gap-3 border-2 p-2 transition-colors motion-reduce:transition-none ${
              selected
                ? 'border-alert bg-coal/30'
                : 'border-transparent hover:border-rule-light'
            }`}
          >
            <div className="relative aspect-square w-20 shrink-0 overflow-hidden border-2 border-ink">
              <EventImage event={event} size="thumb" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-extrabold tracking-wide uppercase">
                {event.onView ? onViewText(event) : dateChip(event)}
              </p>
              <h2 className="mt-0.5 line-clamp-2 leading-snug font-bold [overflow-wrap:anywhere]">
                <Link to={`/events/${event.id}`} className="hover:underline">
                  {event.title}
                </Link>
              </h2>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <LineBadge line={event.line} />
                <span>{event.stop}</span>
                <span className="text-muted">
                  · {priceText(event.price, event.isFree)}
                </span>
              </p>
              {event.change && <AlertChip change={event.change} />}
            </div>
            {event.location ? (
              <button
                type="button"
                onClick={() => onSelect(event.id)}
                aria-label={`Show ${event.title} on the map`}
                className="self-start border-2 border-ink px-2 py-1 text-xs font-bold hover:bg-ink hover:text-on-ink"
              >
                Map
              </button>
            ) : (
              <span className="self-start text-xs text-muted">No pin</span>
            )}
          </li>
        )
      })}
    </ul>
  )
}
