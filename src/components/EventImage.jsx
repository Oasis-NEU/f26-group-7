import { useState } from 'react'
import { imageAt } from '../lib/rails'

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
// its niche and title in big type on its T line's color.
function Poster({ event, size }) {
  const colors = POSTERS[event.line] ?? 'bg-ink text-on-ink'
  return (
    <div
      aria-hidden="true"
      className={`flex h-full w-full flex-col justify-between overflow-hidden p-3 ${colors}`}
    >
      <span className="text-xs font-extrabold tracking-widest uppercase">
        {event.niche}
      </span>
      {size !== 'thumb' && (
        <span className="line-clamp-3 text-2xl leading-none font-extrabold tracking-tight">
          {event.title}
        </span>
      )}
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
