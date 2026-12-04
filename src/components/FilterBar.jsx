import { useEffect, useId, useRef, useState } from 'react'
import {
  DEFAULT_FILTERS,
  PRICE_OPTIONS,
  WALK_OPTIONS,
  WHEN_OPTIONS,
  hasFilters,
} from '../lib/filters'
import { STOPS } from '../lib/stops'
import NicheTabs from './NicheTabs'
import { Button } from './ui/Button'
import Select from './ui/Select'
import TextField from './ui/TextField'

// How long typing has to pause before the search runs.
export const TYPING_PAUSE_MS = 350

const STOP_CHOICES = STOPS.map((stop) => ({
  value: stop.name,
  label: stop.name,
}))

// The search box keeps its own text while you type, and tells the page
// once you pause, so every keystroke isn't a new search.
function SearchBox({ value, onSearch, hideLabel = false }) {
  const [text, setText] = useState(value)
  const [seen, setSeen] = useState(value)
  const timer = useRef(null)

  // Follow outside changes (Clear filters, the Back button): when the
  // page's search changes to something we haven't seen, show it. This is
  // React's way to adjust state when a prop changes, without an extra
  // render.
  if (value !== seen) {
    setSeen(value)
    setText(value)
  }

  useEffect(() => () => clearTimeout(timer.current), [])

  function handleChange(event) {
    const next = event.target.value
    setText(next)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => onSearch(next), TYPING_PAUSE_MS)
  }

  return (
    <TextField
      label="Search"
      hideLabel={hideLabel}
      type="search"
      placeholder="Vinyl, jazz, thrift…"
      value={text}
      onChange={handleChange}
    />
  )
}

// How many of When, Distance and Price are set away from the defaults.
function moreInUse(filters) {
  return [
    filters.when !== DEFAULT_FILTERS.when,
    Boolean(filters.walk),
    Boolean(filters.price),
  ].filter(Boolean).length
}

// Every filter for Home and Explore. `onChange(changes, { replace })`
// updates some filters; `homeStop` is where distance starts by default;
// `counts` adds how many events each niche has. `compact` packs it into a
// toolbar (Explore): the search beside the buttons, and the niches on one
// line that scrolls sideways.
export default function FilterBar({
  filters,
  onChange,
  homeStop,
  counts = null,
  compact = false,
}) {
  const inUse = moreInUse(filters)
  // When, Distance and Price sit behind "More filters", so search and the
  // niches come first; they're open whenever one of them is in use.
  const [open, setOpen] = useState(inUse > 0)
  const moreId = useId()
  const showMore = open || inUse > 0

  function pick(key) {
    return (event) => onChange({ [key]: event.target.value })
  }

  function pickWalk(event) {
    const walk = event.target.value
    // A distance needs a starting stop: your home stop, or Park Street.
    onChange({ walk, near: filters.near || homeStop || 'Park Street' })
  }

  const buttons = (
    <div className="flex flex-wrap gap-3">
      <Button
        variant="outline"
        aria-expanded={showMore}
        aria-controls={moreId}
        className="px-3 py-2 text-sm"
        onClick={() => setOpen(!showMore)}
        disabled={inUse > 0}
      >
        {showMore ? 'Fewer filters' : 'More filters'}
        {inUse > 0 && ` (${inUse})`}
      </Button>
      {hasFilters(filters) && (
        <Button
          variant="outline"
          className="px-3 py-2 text-sm"
          onClick={() => onChange(DEFAULT_FILTERS)}
        >
          Clear filters
        </Button>
      )}
    </div>
  )
  const search = (
    <SearchBox
      value={filters.q}
      onSearch={(q) => onChange({ q }, { replace: true })}
      hideLabel={compact}
    />
  )
  const niches = (
    <NicheTabs
      selected={filters.niches}
      onChange={(niches) => onChange({ niches })}
      counts={counts}
      oneLine={compact}
    />
  )

  return (
    <div className={`grid ${compact ? 'gap-3' : 'gap-5'}`}>
      {compact ? (
        <div className="grid items-center gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          {search}
          {buttons}
        </div>
      ) : (
        <>
          {search}
          {niches}
          {buttons}
        </>
      )}
      {compact && niches}

      <div
        id={moreId}
        hidden={!showMore}
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        <Select
          label="When"
          options={WHEN_OPTIONS}
          value={filters.when}
          onChange={pick('when')}
        />
        <Select
          label="Distance"
          options={WALK_OPTIONS}
          value={filters.walk}
          onChange={pickWalk}
        />
        <Select
          label="Price"
          options={PRICE_OPTIONS}
          value={filters.price}
          onChange={pick('price')}
        />

        {filters.when === 'dates' && (
          <>
            <TextField
              label="From"
              type="date"
              value={filters.from}
              onChange={pick('from')}
            />
            <TextField
              label="To"
              type="date"
              value={filters.to}
              onChange={pick('to')}
            />
          </>
        )}

        {filters.walk && (
          <Select
            label="From the stop"
            options={STOP_CHOICES}
            value={filters.near}
            onChange={pick('near')}
          />
        )}
      </div>
    </div>
  )
}
