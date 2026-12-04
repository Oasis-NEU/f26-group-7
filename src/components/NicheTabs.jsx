import { NICHES } from '../lib/niches'

// Square tabs that share their 2px borders. Pick any number of niches;
// "All" is lit when none are picked, and clicking it clears them.
// `selected` (a list) and `onChange` come from the page. `counts` (optional,
// { niche: number }) adds how many events each has; niches with none are
// dimmed but can still be picked.
// `oneLine` keeps them on one line that scrolls sideways (a toolbar).
export default function NicheTabs({
  selected,
  onChange,
  counts = null,
  oneLine = false,
}) {
  function toggle(niche) {
    if (niche === 'All') return onChange([])
    onChange(
      selected.includes(niche)
        ? selected.filter((n) => n !== niche)
        : [...selected, niche],
    )
  }

  return (
    <div
      className={`flex overflow-x-auto pt-0.5 pl-0.5 ${oneLine ? '' : 'md:flex-wrap'}`}
    >
      {NICHES.map((niche) => {
        const isOn =
          niche === 'All' ? selected.length === 0 : selected.includes(niche)
        const count = counts && niche !== 'All' ? (counts[niche] ?? 0) : null
        return (
          <button
            key={niche}
            type="button"
            aria-pressed={isOn}
            // "Live music 77 events": the count read as part of the name.
            aria-label={
              count !== null ? `${niche} ${count} events` : undefined
            }
            onClick={() => toggle(niche)}
            className={`-mt-0.5 -ml-0.5 border-2 border-ink px-3.5 py-2.5 text-sm font-bold whitespace-nowrap ${
              isOn ? 'bg-ink text-on-ink' : ''
            } ${count === 0 && !isOn ? 'text-muted' : ''}`}
          >
            {niche}
            {/* A real space, so the visible text ("Thrift 0") matches the
                start of the label ("Thrift 0 events"). */}
            {count !== null && ' '}
            {count !== null && (
              <span
                aria-hidden="true"
                className="ml-1 text-xs font-semibold opacity-80"
              >
                {count}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
