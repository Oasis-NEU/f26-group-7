import { useRef } from 'react'
import { Link } from 'react-router'
import EventCard from './EventCard'
import { ArrowUpRightIcon } from './Icons'

function Arrow({ direction, label, onClick }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="hidden size-10 place-items-center border-2 border-ink text-xl font-bold hover:bg-ink hover:text-on-ink md:grid"
    >
      <span aria-hidden="true">{direction === 'back' ? '←' : '→'}</span>
    </button>
  )
}

// A row of photo cards that scrolls sideways (swipe on phones, arrows on
// bigger screens). `items` is [{ event, notes }]; nothing shows without
// any. `seeAll` ({ to, label }) links to the full list.
export default function EventRail({ id, title, intro, items, seeAll }) {
  const list = useRef(null)
  if (items.length === 0) return null

  function scroll(direction) {
    const element = list.current
    const reduce = window.matchMedia?.(
      '(prefers-reduced-motion: reduce)',
    )?.matches
    element.scrollBy({
      left: direction * element.clientWidth * 0.9,
      behavior: reduce ? 'auto' : 'smooth',
    })
  }

  return (
    <section aria-labelledby={id} className="pb-10">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <h2 id={id} className="text-title font-extrabold">
            {title}
          </h2>
          {intro && <p className="mt-1 text-[15px]">{intro}</p>}
        </div>
        <div className="flex items-center gap-2">
          {seeAll && (
            <Link
              to={seeAll.to}
              className="mr-2 inline-flex items-center gap-1 text-[15px] font-bold underline underline-offset-4"
            >
              {seeAll.label}
              <ArrowUpRightIcon className="size-3.5" />
            </Link>
          )}
          {items.length > 2 && (
            <>
              <Arrow
                direction="back"
                label={`Scroll ${title} back`}
                onClick={() => scroll(-1)}
              />
              <Arrow
                direction="forward"
                label={`Scroll ${title} forward`}
                onClick={() => scroll(1)}
              />
            </>
          )}
        </div>
      </div>
      <ul
        ref={list}
        className="-mx-4 mt-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto scroll-smooth px-4 pb-2 motion-reduce:scroll-auto md:mx-0 md:scroll-px-0 md:px-0"
      >
        {items.map(({ event, notes }) => (
          <li
            key={event.id}
            className="w-[72%] shrink-0 snap-start sm:w-[44%] lg:w-[calc(25%-0.75rem)]"
          >
            <EventCard event={event} notes={notes} />
          </li>
        ))}
      </ul>
    </section>
  )
}
