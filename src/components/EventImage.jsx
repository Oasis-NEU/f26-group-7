import { useState } from 'react'
import { imageAt, posterTitleSize } from '../lib/rails'

// Poster colors by T line, so an event without a photo still looks like
// it belongs to its part of the map. Full class names, for Tailwind.
const POSTERS = {
  'GL B': 'bg-green-line text-white',
  'GL C': 'bg-green-line text-white',
  'GL D': 'bg-green-line text-white',
  'GL E': 'bg-green-line text-white',
  GL: 'bg-green-line text-white',
  RL: 'bg-red-line text-white',
  OL: 'bg-orange-line text-coal',
  BL: 'bg-blue-line text-white',
}

// A made-up poster for an event with no photo (or one that won't load):
// its niche, its T line and its title in big type on the line's color.
// A thumbnail is too small for words, so it shows just the line.
function Poster({ event, size }) {
  const colors = POSTERS[event.line] ?? 'bg-ink text-on-ink'
  if (size === 'thumb') {
    return (
      <div
        aria-hidden="true"
        className={`grid h-full w-full place-items-center text-sm font-extrabold ${colors}`}
      >
        {event.line ?? '•'}
      </div>
    )
  }
  return (
    <div
      aria-hidden="true"
      className={`@container flex h-full w-full flex-col justify-between overflow-hidden p-[6cqw] ${colors}`}
    >
      <div className="flex items-start justify-between gap-2 text-[max(11px,4cqw)] font-extrabold tracking-widest uppercase">
        <span className="truncate">{event.niche}</span>
        {event.line && <span className="shrink-0">{event.line}</span>}
      </div>
      <p
        className="line-clamp-4 leading-[0.95] font-extrabold tracking-tight [overflow-wrap:anywhere] hyphens-auto"
        style={{ fontSize: `${posterTitleSize(event.title)}cqw` }}
      >
        {event.title}
      </p>
    </div>
  )
}

// An event's photo, filling its box (the box sets the shape), or a poster
// when there's no photo. Decorative: the title is always written beside
// it, so it's hidden from screen readers. `size` is 'card', 'hero' or
// 'thumb'; `eager` loads it right away (the spotlight) instead of when
// it scrolls near.
export default function EventImage({ event, size = 'card', eager = false }) {
  const [failed, setFailed] = useState(false)
  const url = imageAt(event.imageUrl, size)
  if (!url || failed) return <Poster event={event} size={size} />
  return (
    <img
      src={url}
      alt=""
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailed(true)}
      className="h-full w-full object-cover"
    />
  )
}
