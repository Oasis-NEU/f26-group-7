import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import FilterBar from '../components/FilterBar'
import EventRail from '../components/EventRail'
import FriendsActivity from '../components/FriendsActivity'
import LazyEventMap from '../components/LazyEventMap'
import Spotlight from '../components/Spotlight'
import Timetable from '../components/Timetable'
import TonightPanel from '../components/TonightPanel'
import { Button, ButtonLink } from '../components/ui/Button'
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
import { recommend } from '../lib/recommend'
import { firstName } from '../lib/names'
import {
  freeThisWeek,
  friendsAreGoing,
  pickSpotlights,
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
import { usePageTitle } from '../lib/pageTitle'

// "Welcome back, Jordan" when logged in, else what Espial is for.
function headline(profile) {
  const name = firstName(profile?.displayName) || profile?.username
  return name ? `Welcome back, ${name}` : 'Find the small stuff'
}

// The line under the headline: loading, an error, or what's shown.
// "12 small things happening near the T this week."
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
  return `${count} small ${one ? 'thing' : 'things'} happening near the T ${when}.`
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

// How many events each niche has in the dates shown: { 'Live music': 77 }.
function countByNiche(events) {
  const counts = {}
  for (const event of events)
    counts[event.niche] = (counts[event.niche] ?? 0) + 1
  return counts
}

// Under the search: jumps down the page to the parts that are there.
function JumpLinks({ links }) {
  return (
    <nav aria-label="On this page" className="-mt-4 pb-8">
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[15px] font-bold">
        {links.map(({ href, label }) => (
          <li key={href}>
            <a href={href} className="underline underline-offset-4">
              {label} <span aria-hidden="true">↓</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

// When the niches picked have nothing in the dates shown: say so, and
// offer a longer look or posting one.
function NothingInNiche({ filters, onChange }) {
  const names = filters.niches.join(' or ')
  return (
    <EmptyState
      title={`No ${names} events ${whenText(filters)} yet`}
      message="Small things get posted all the time. Try a longer look, or tell everyone about one you know."
    >
      <div className="flex flex-wrap justify-center gap-3">
        {filters.when !== 'month' && (
          <Button onClick={() => onChange({ when: 'month' })}>
            Look at the next 30 days
          </Button>
        )}
        <ButtonLink to="/events/new" variant="outline">
          Know one? Post it
        </ButtonLink>
      </div>
    </EmptyState>
  )
}

export default function Home() {
  const { profile } = useAuth()
  usePageTitle('Small events near the T')
  const [params, setParams] = useSearchParams()
  const filters = readFilters(params)
  const search = useEventSearch(filters)
  // The same search without the niches picked, for the count on each
  // niche (the same as `search` when no niche is picked).
  const everyNiche = useEventSearch({ ...filters, niches: [] })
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
  const trendCards = trends.items.map((trend) => ({
    event: trend.event,
    notes: [trendText(trend)],
  }))
  // This week's events, once the plain Home search has them (not while a
  // new search's results are still loading over the old ones).
  const week = !filtered && !search.isPlaceholderData ? events : []
  const circle = useMyCircle()
  const friendRsvps = useFriendRsvps(week.map((event) => event.id))
  const picks = filtered
    ? []
    : pickSpotlights(week, { recommended, trending: trendCards, now })

  // The spotlight's events aren't repeated right below it.
  const shown = new Set(picks.map((pick) => pick.event.id))
  const without = (items) => items.filter(({ event }) => !shown.has(event.id))
  const rows = filtered
    ? null
    : {
        tonight: without(tonight(week, now)),
        recommended: without(recommended),
        weekend: without(thisWeekend(week, now)),
        friends: without(
          friendsAreGoing(
            week,
            friendRsvps.data ?? [],
            circle.data?.friends ?? [],
            now,
          ),
        ),
        trending: without(trendCards),
        niche: topNiche(week, now),
        free: without(freeThisWeek(week, now)),
        onView: onView.map((event) => ({ event, notes: [onViewText(event)] })),
      }
  const jumps = rows
    ? [
        rows.tonight.length > 0 && { href: '#tonight', label: 'Tonight' },
        rows.weekend.length > 0 && { href: '#weekend', label: 'This weekend' },
        { href: '#week', label: 'Whole week & map' },
      ].filter(Boolean)
    : []
  const nicheEmpty =
    filters.niches.length > 0 && search.isSuccess && events.length === 0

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

      {picks.length > 0 && (
        <div className="pb-10">
          <Spotlight picks={picks} now={now} />
        </div>
      )}

      <section aria-label="Filters" className="pb-10">
        <FilterBar
          filters={filters}
          onChange={changeFilters}
          homeStop={profile?.homeStop}
          counts={everyNiche.data ? countByNiche(everyNiche.data.events) : null}
        />
      </section>

      {rows ? (
        <>
          {jumps.length > 1 && <JumpLinks links={jumps} />}
          <EventRail
            id="tonight"
            accent={0}
            title="Tonight"
            items={rows.tonight}
            seeAll={seeAll({ when: 'today' })}
          />
          <EventRail
            id="recommended"
            accent={1}
            title="Recommended for you"
            intro="Picked from this week’s events, with why."
            items={rows.recommended}
          />
          <EventRail
            id="weekend"
            accent={2}
            title="This weekend"
            items={rows.weekend}
            seeAll={seeAll({ when: 'weekend' })}
          />
        </>
      ) : (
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
      )}

      <section
        aria-labelledby="week"
        className="scroll-mt-4 border-t-[6px] border-ink pt-6 pb-12"
      >
        <h2 id="week" className="text-title font-extrabold">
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
              empty={
                nicheEmpty ? (
                  <NothingInNiche filters={filters} onChange={changeFilters} />
                ) : null
              }
            />
            {search.data?.capped && (
              <p className="mt-6 font-bold">
                Showing the first {SEARCH_LIMIT}. Narrow the filters to see the
                rest.
              </p>
            )}
          </div>
          {/* The map stays beside the timetable as it scrolls. */}
          <aside className="max-w-120 lg:sticky lg:top-4 lg:self-start">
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
      </section>

      {rows && (
        <>
          <h2 className="pb-6 text-3xl font-extrabold tracking-tight">
            More to explore
          </h2>
          <EventRail
            id="friends-going"
            accent={3}
            title="Your friends are going"
            items={rows.friends}
          />
          <EventRail
            id="trending"
            accent={0}
            title={
              trends.near
                ? `Trending near ${profile.homeStop}`
                : 'Trending this week'
            }
            intro="What people are going to, saving and sharing."
            items={rows.trending}
          />
          {rows.niche && (
            <EventRail
              id="top-niche"
              accent={1}
              title={`${rows.niche.niche} this week`}
              items={without(rows.niche.items)}
              seeAll={seeAll({ niches: [rows.niche.niche] })}
            />
          )}
          <EventRail
            id="free"
            accent={2}
            title="Free this week"
            items={rows.free}
            seeAll={seeAll({ price: 'free' })}
          />
          <EventRail
            id="on-view"
            accent={3}
            title="On view"
            intro="Exhibitions you can drop in on, any day they’re open."
            items={rows.onView}
          />
          <FriendsActivity />
        </>
      )}
    </main>
  )
}
