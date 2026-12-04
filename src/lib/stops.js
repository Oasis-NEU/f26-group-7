import SHARED_STOPS from '../../shared/stops.json'

// The T stations Espial covers (every subway station): { name, line,
// lines, area, lat, lng }. They live in
// shared/stops.json, which the engine (engine/stops.py) reads too, so the
// two can't drift apart.
export const STOPS = SHARED_STOPS

export function findStop(name) {
  return STOPS.find((stop) => stop.name === name) ?? null
}

// The lines, in the order menus show them, with their names.
export const LINE_GROUPS = [
  ['RL', 'Red Line'],
  ['OL', 'Orange Line'],
  ['BL', 'Blue Line'],
  ['GL B', 'Green Line B'],
  ['GL C', 'Green Line C'],
  ['GL D', 'Green Line D'],
  ['GL E', 'Green Line E'],
]

// Every station under each line it's on (a transfer station is under
// each of its lines), A to Z: "Kenmore, Fenway".
export function stopGroups(stops = STOPS) {
  return LINE_GROUPS.map(([line, group]) => ({
    group,
    options: stops
      .filter((stop) => (stop.lines ?? [stop.line]).includes(line))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((stop) => ({
        value: stop.name,
        label: `${stop.name}, ${stop.area}`,
      })),
  })).filter(({ options }) => options.length > 0)
}

// For a <Select>: an empty first choice, then the stations by line.
export const STOP_OPTIONS = [
  { value: '', label: 'Choose a stop' },
  ...stopGroups(),
]
