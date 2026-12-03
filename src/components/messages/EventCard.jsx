import { Link } from 'react-router'
import { timeRange } from '../../lib/dates'
import { actualEnd, actualStart, onViewText } from '../../lib/schedule'
import LineBadge from '../LineBadge'

// An event shared in a chat: a small card that opens its page. If the
// event isn't published any more, a note says so.
export default function EventCard({ event }) {
  if (!event) {
    return (
      <p className="mt-2 border-2 border-dashed border-current px-3 py-2 text-sm">
        This event isn’t available any more.
      </p>
    )
  }
  return (
    <Link
      to={`/events/${event.id}`}
      className="mt-2 grid min-w-0 gap-1 border-2 border-current bg-paper px-3 py-2 [overflow-wrap:anywhere] text-ink hover:underline"
    >
      <span className="text-xs font-bold">{event.niche}</span>
      <span className="font-bold">{event.title}</span>
      <span className="text-sm">
        {event.onView
          ? onViewText(event)
          : timeRange(actualStart(event), actualEnd(event))}
      </span>
      <span className="flex items-center gap-2 text-sm">
        <LineBadge line={event.line} />
        {event.stop}
      </span>
    </Link>
  )
}
