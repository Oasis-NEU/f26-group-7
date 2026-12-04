import { useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import ExploreList from '../components/ExploreList'
import FilterBar from '../components/FilterBar'
import LazyEventMap from '../components/LazyEventMap'
import { Button } from '../components/ui/Button'
import EmptyState from '../components/ui/EmptyState'
import { SEARCH_LIMIT } from '../lib/events'
import {
  DEFAULT_FILTERS,
  hasFilters,
  readFilters,
  walkArea,
  whenText,
  writeFilters,
} from '../lib/filters'
import { useAuth } from '../lib/useAuth'
import { useEventSearch } from '../lib/useEventSearch'
import { usePageTitle } from '../lib/pageTitle'

// "14 events this week." or "3 results for “jazz” this weekend.", plus a
// note when some events have no exact spot to pin.
function countText(search, filters) {
  if (search.isPending) return 'Loading events…'
  if (search.isError) return 'Events didn’t load.'

  const { events, capped } = search.data
  const count = capped ? `${SEARCH_LIMIT}+` : events.length
  const one = events.length === 1
  const words = filters.q.trim()
  const what = words
    ? `${one ? 'result' : 'results'} for “${words}”`
    : one
      ? 'event'
      : 'events'
  const text = `${count} ${what} ${whenText(filters)}.`

  const unpinned = events.filter((event) => !event.location).length
  if (!unpinned) return text
  return `${text} ${unpinned} without an exact spot ${unpinned === 1 ? 'is' : 'are'} only in the list.`
}

// The full map: the same filters as Home, in a toolbar that stays put,
// with a list that scrolls on its own beside a map that fills the rest.
// Picking a pin marks its row (scrolling only the list); picking a row
// marks its pin. On phones, a List | Map switch shows one at a time.
export default function Explore() {
  const { profile } = useAuth()
  usePageTitle('Explore')
  const [params, setParams] = useSearchParams()
  const filters = readFilters(params)
  const search = useEventSearch(filters)
  const everyNiche = useEventSearch({ ...filters, niches: [] })
  const [selectedId, setSelectedId] = useState(null)
  const [hoveredId, setHoveredId] = useState(null)
  const [view, setView] = useState('list') // phones: 'list' or 'map'
  const listRef = useRef(null)

  function changeFilters(changes, { replace = false } = {}) {
    setParams(writeFilters({ ...filters, ...changes }), { replace })
  }

  // From the map: mark the event's row, and scroll the list (only the
  // list, never the page) so it's in view.
  function selectFromMap(id) {
    setSelectedId(id)
    const panel = listRef.current
    const row = panel?.querySelector(`[data-event-id="${id}"]`)
    if (!panel || !row || id === null) return
    const top = row.offsetTop - panel.offsetTop
    const visible =
      top >= panel.scrollTop &&
      top + row.offsetHeight <= panel.scrollTop + panel.clientHeight
    if (!visible) panel.scrollTo?.({ top: top - 12, behavior: 'smooth' })
  }

  // From the list: mark the pin (the map moves only if it's off the edge).
  // On phones, show the map.
  function selectFromList(id) {
    setSelectedId(id)
    setView('map')
  }

  const events = search.data?.events ?? []
  // Things at a set time first (soonest first), then exhibitions, which
  // started weeks ago and would otherwise top the list.
  const listed = [
    ...events.filter((event) => !event.onView),
    ...events.filter((event) => event.onView),
  ]
  const filtered = hasFilters(filters)
  const counts = {}
  for (const event of everyNiche.data?.events ?? []) {
    counts[event.niche] = (counts[event.niche] ?? 0) + 1
  }

  let list
  if (search.isPending) {
    list = <p className="py-4">Loading events…</p>
  } else if (search.isError) {
    list = (
      <p className="py-4 text-lg">
        Something went wrong loading events. Try refreshing the page.
      </p>
    )
  } else if (events.length === 0) {
    list = filtered ? (
      <EmptyState
        title="Nothing matches these filters"
        message="Try a longer date range, more niches or a farther walk."
      >
        <Button onClick={() => changeFilters(DEFAULT_FILTERS)}>
          Clear filters
        </Button>
      </EmptyState>
    ) : (
      <p className="py-4 text-lg">No events this week yet.</p>
    )
  } else {
    list = (
      <ExploreList
        events={listed}
        selectedId={selectedId}
        onSelect={selectFromList}
        onHover={setHoveredId}
      />
    )
  }

  const tab = (name, label) => (
    <button
      type="button"
      aria-pressed={view === name}
      onClick={() => setView(name)}
      className={`flex-1 border-2 border-ink px-3 py-2 text-sm font-bold ${
        view === name ? 'bg-ink text-on-ink' : ''
      }`}
    >
      {label}
    </button>
  )

  return (
    <main className="mx-auto max-w-content px-4 pb-6 md:px-10">
      {/* On wide screens this fills the window: the toolbar, then the list
          and the map, each scrolling on its own. */}
      <div className="flex flex-col lg:h-[calc(100dvh-1rem)]">
        <section
          aria-label="Filters"
          className="sticky top-0 z-20 border-b-2 border-ink bg-paper pt-4 pb-4"
        >
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <h1 className="text-3xl font-extrabold tracking-tight">Explore</h1>
            <p className="text-[15px]" role="status">
              {countText(search, filters)}
            </p>
          </div>
          <FilterBar
            compact
            filters={filters}
            onChange={changeFilters}
            homeStop={profile?.homeStop}
            counts={everyNiche.data ? counts : null}
          />
          <div className="mt-3 flex gap-2 lg:hidden" aria-label="Show">
            {tab('list', 'List')}
            {tab('map', 'Map')}
          </div>
        </section>

        <div className="grid min-h-0 flex-1 gap-4 pt-4 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
          <section
            ref={listRef}
            aria-label="Events"
            className={`relative min-h-0 overflow-y-auto pr-1 lg:block ${
              view === 'list' ? '' : 'hidden'
            } ${search.isPlaceholderData ? 'opacity-60' : ''}`}
            aria-busy={search.isFetching}
          >
            {list}
            {search.data?.capped && (
              <p className="mt-6 font-bold">
                Showing the first {SEARCH_LIMIT}. Narrow the filters to see the
                rest.
              </p>
            )}
          </section>
          <div className={`min-h-0 lg:block ${view === 'map' ? '' : 'hidden'}`}>
            <LazyEventMap
              events={events}
              selectedId={selectedId}
              hoveredId={hoveredId}
              onSelect={selectFromMap}
              walkArea={walkArea(filters)}
              className="h-[70dvh] lg:h-full"
            />
          </div>
        </div>
      </div>
    </main>
  )
}
