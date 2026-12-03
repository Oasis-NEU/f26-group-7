import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import FilterBar from '../components/FilterBar'
import EventPicks from '../components/EventPicks'
import FriendsActivity from '../components/FriendsActivity'
import LazyEventMap from '../components/LazyEventMap'
import OnView from '../components/OnView'
import Timetable from '../components/Timetable'
import TonightPanel from '../components/TonightPanel'
import { SEARCH_LIMIT } from '../lib/events'
import {
  DEFAULT_FILTERS,
  hasFilters,
  readFilters,
  walkArea,
  whenText,
  writeFilters,
} from '../lib/filters'
import { recommend } from '../lib/recommend'
import { firstName } from '../lib/names'
import { nextEvent } from '../lib/schedule'
import { useAuth } from '../lib/useAuth'
import { pickTrending, trendText } from '../lib/trending'
import { useEventSearch } from '../lib/useEventSearch'
import { useMyCircle } from '../lib/useFriends'
import { useFriendRsvps, useTrending } from '../lib/useHome'
import { useMyUpcoming } from '../lib/useMyEvents'

// "Welcome back, Jordan" when logged in. The display size is huge, so
// only the first name.
function headline(profile) {
  const name = firstName(profile?.displayName) || profile?.username
  return name ? `Welcome back, ${name}` : 'Find the small stuff'
}

// The line under the headline: loading, an error, or what's shown.
// "12 small things happening around Fenway and downtown this week."
// "3 results for “jazz” this weekend."
function countText(search, filters) {
  if (search.isPending) return 'Loading events…'
  if (search.isError) return 'Events didn’t load.'

  const { events, capped } = search.data
  const count = capped ? `${SEARCH_LIMIT}+` : events.length
  const one = events.length === 1
  const when = whenText(filters)
  const words = filters.q.trim()

  if (words) {
    return `${count} ${one ? 'result' : 'results'} for “${words}” ${when}.`
  }
  return `${count} small ${one ? 'thing' : 'things'} happening around Fenway and downtown ${when}.`
}

function timetableStatus(search) {
  if (search.isPending) return 'loading'
  if (search.isError) return 'error'
  return 'ready'
}

// "Recommended for you": this week's events (the plain Home search) scored
// against your niches, home stop, RSVPs, friends' RSVPs and what's
// trending (see recommend.js). [{ event, notes }]. Nothing while filtered,
// logged out, or until everything it uses has loaded, so the picks don't
// shuffle as each part arrives.
function useRecommended(search, filtered, profile, now) {
  const week =
    !filtered && search.data && !search.isPlaceholderData
      ? search.data.events
      : []
  const circle = useMyCircle()
  const friendRsvps = useFriendRsvps(week.map((event) => event.id))
  const mine = useMyUpcoming()
  const trending = useTrending()

  const loading = [circle, friendRsvps, mine, trending].some(
    (query) => query.isLoading,
  )
  if (!profile || week.length === 0 || loading || !mine.data) return []
  return recommend({
    events: week,
    profile,
    mine: mine.data,
    friendRsvps: friendRsvps.data ?? [],
    friends: circle.data?.friends ?? [],
    trendingIds: new Set((trending.data ?? []).map((trend) => trend.event.id)),
    now,
  }).map(({ event, reasons }) => ({ event, notes: reasons }))
}

export default function Home() {
  const { profile } = useAuth()
  const [params, setParams] = useSearchParams()
  const filters = readFilters(params)
  const search = useEventSearch(filters)
  // The event whose pin was clicked on the map.
  const [selectedId, setSelectedId] = useState(null)

  // Picking from a menu adds a step the Back button can undo; typing in
  // the search box replaces the current step instead of adding one per
  // pause.
  function changeFilters(changes, { replace = false } = {}) {
    setParams(writeFilters({ ...filters, ...changes }), { replace })
  }

  const events = search.data?.events ?? []
  // Exhibitions get their own row; the timetable is for things at a time.
  const onView = events.filter((event) => event.onView)
  const timed = events.filter((event) => !event.onView)
  const now = new Date()
  const next = nextEvent(timed, now)
  const filtered = hasFilters(filters)
  // The same filters on the full map.
  const query = writeFilters(filters).toString()
  const exploreLink = query ? `/explore?${query}` : '/explore'
  const recommended = useRecommended(search, filtered, profile, now)
  const trending = useTrending()
  // Only on a plain Home page, so they don't compete with search results.
  const trends =
    !filtered && trending.data
      ? pickTrending(trending.data, profile?.homeStop, now)
      : { near: false, items: [] }

  return (
    <main className="mx-auto max-w-content px-4 pb-20 md:px-10">
      <section className="grid gap-6 py-10 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] md:gap-12 md:py-12">
        <h1 className="text-display font-extrabold text-balance">
          {headline(profile)}
        </h1>
        <p className="text-lg md:pt-3" role="status">
          {countText(search, filters)}
        </p>
      </section>

      <section aria-label="Filters" className="pb-8">
        <FilterBar
          filters={filters}
          onChange={changeFilters}
          homeStop={profile?.homeStop}
        />
      </section>

      <EventPicks
        id="recommended"
        title="Recommended for you"
        intro="Picked from this week’s events, with why."
        items={recommended}
      />
      <EventPicks
        id="trending"
        title={
          trends.near
            ? `Trending near ${profile.homeStop}`
            : 'Trending this week'
        }
        intro="What people are going to, saving and sharing."
        items={trends.items.map((trend) => ({
          event: trend.event,
          notes: [trendText(trend)],
        }))}
      />
      {!filtered && <FriendsActivity />}
      <OnView events={onView} />

      <div className="grid gap-12 border-t-[6px] border-ink pt-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        {/* Dimmed while new results load over the old ones. */}
        <div
          className={search.isPlaceholderData ? 'opacity-60' : ''}
          aria-busy={search.isFetching}
        >
          <Timetable
            events={timed}
            hasOnView={onView.length > 0}
            status={timetableStatus(search)}
            filtered={filtered}
            onClear={() => changeFilters(DEFAULT_FILTERS)}
          />
          {search.data?.capped && (
            <p className="mt-6 font-bold">
              Showing the first {SEARCH_LIMIT}. Narrow the filters to see the
              rest.
            </p>
          )}
        </div>
        <aside className="max-w-120">
          <LazyEventMap
            compact
            events={events}
            selectedId={selectedId}
            onSelect={setSelectedId}
            walkArea={walkArea(filters)}
            className="aspect-4/3"
          />
          <Link
            to={exploreLink}
            className="mt-3 inline-block font-bold underline"
          >
            Open the full map
          </Link>
          <TonightPanel event={next} now={now} />
        </aside>
      </div>
    </main>
  )
}
