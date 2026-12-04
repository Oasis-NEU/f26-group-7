import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import FilterBar from '../components/FilterBar'
import EventRail from '../components/EventRail'
import FriendsActivity from '../components/FriendsActivity'
import LazyEventMap from '../components/LazyEventMap'
import Spotlight from '../components/Spotlight'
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
import {
  freeThisWeek,
  friendsAreGoing,
  pickSpotlight,
  thisWeekend,
  tonight,
  topNiche,
} from '../lib/rails'
import { nextEvent, onViewText } from '../lib/schedule'
import { useAuth } from '../lib/useAuth'
import { pickTrending, trendText } from '../lib/trending'
import { useEventSearch } from '../lib/useEventSearch'
import { useMyCircle } from '../lib/useFriends'
import { useFriendRsvps, useTrending } from '../lib/useHome'
import { useMyUpcoming } from '../lib/useMyEvents'

// "Welcome back, Jordan" when logged in, else what Espial is for.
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

// A link to the timetable with some filters on: "See all" on a row.
function seeAll(changes, label = 'See all') {
  const query = writeFilters({ ...DEFAULT_FILTERS, ...changes }).toString()
  return { to: `/?${query}`, label }
}

// The rows of photo cards, on a plain Home page (not while filtered).
function Rails({
  skip,
  week,
  onView,
  recommended,
  trends,
  homeStop,
  friendRsvps,
  friends,
  now,
}) {
  // The spotlight's event isn't repeated right below it.
  const without = (items) => items.filter(({ event }) => event.id !== skip)
  const niche = topNiche(week, now)
  return (
    <>
      <EventRail
        id="tonight"
        title="Tonight"
        items={without(tonight(week, now))}
        seeAll={seeAll({ when: 'today' })}
      />
      <EventRail
        id="recommended"
        title="Recommended for you"
        intro="Picked from this week’s events, with why."
        items={without(recommended)}
      />
      <EventRail
        id="weekend"
        title="This weekend"
        items={without(thisWeekend(week, now))}
        seeAll={seeAll({ when: 'weekend' })}
      />
      <EventRail
        id="friends-going"
        title="Your friends are going"
        items={without(friendsAreGoing(week, friendRsvps, friends, now))}
      />
      <EventRail
        id="trending"
        title={trends.near ? `Trending near ${homeStop}` : 'Trending this week'}
        intro="What people are going to, saving and sharing."
        items={without(
          trends.items.map((trend) => ({
            event: trend.event,
            notes: [trendText(trend)],
          })),
        )}
      />
      {niche && (
        <EventRail
          id="top-niche"
          title={`${niche.niche} this week`}
          items={without(niche.items)}
          seeAll={seeAll({ niches: [niche.niche] })}
        />
      )}
      <EventRail
        id="free"
        title="Free this week"
        items={without(freeThisWeek(week, now))}
        seeAll={seeAll({ price: 'free' })}
      />
      <EventRail
        id="on-view"
        title="On view"
        intro="Exhibitions you can drop in on, any day they’re open."
        items={onView.map((event) => ({ event, notes: [onViewText(event)] }))}
      />
    </>
  )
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
  // This week's events, once the plain Home search has them (not while a
  // new search's results are still loading over the old ones).
  const week = !filtered && !search.isPlaceholderData ? events : []
  const circle = useMyCircle()
  const friendRsvps = useFriendRsvps(week.map((event) => event.id))
  const spotlight = filtered
    ? null
    : pickSpotlight(week, {
        recommended,
        trending: trends.items.map((trend) => ({
          event: trend.event,
          notes: [trendText(trend)],
        })),
        now,
      })

  return (
    <main className="mx-auto max-w-content px-4 pb-20 md:px-10">
      <section className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2 pt-8 pb-6 md:pt-10">
        <h1 className="text-4xl leading-none font-extrabold tracking-tight text-balance md:text-5xl">
          {headline(profile)}
        </h1>
        <p className="text-lg" role="status">
          {countText(search, filters)}
        </p>
      </section>

      {spotlight && (
        <div className="pb-10">
          <Spotlight pick={spotlight} now={now} />
        </div>
      )}

      <section aria-label="Filters" className="pb-10">
        <FilterBar
          filters={filters}
          onChange={changeFilters}
          homeStop={profile?.homeStop}
        />
      </section>

      {filtered ? (
        onView.length > 0 && (
          <EventRail
            id="on-view"
            title="On view"
            intro="Exhibitions you can drop in on, any day they’re open."
            items={onView.map((event) => ({
              event,
              notes: [onViewText(event)],
            }))}
          />
        )
      ) : (
        <>
          <Rails
            skip={spotlight?.event.id}
            week={week}
            onView={onView}
            recommended={recommended}
            trends={trends}
            homeStop={profile?.homeStop}
            friendRsvps={friendRsvps.data ?? []}
            friends={circle.data?.friends ?? []}
            now={now}
          />
          <FriendsActivity />
        </>
      )}

      <h2 className="border-t-[6px] border-ink pt-6 text-title font-extrabold">
        {filtered ? 'Results' : 'The whole week'}
      </h2>
      <div className="mt-4 grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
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
