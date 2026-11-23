import SHARED_STOPS from '../../shared/stops.json'

// The T stops Espial covers: { name, line, area, lat, lng }. They live in
// shared/stops.json, which the engine (engine/stops.py) reads too, so the
// two can't drift apart.
export const STOPS = SHARED_STOPS

export function findStop(name) {
  return STOPS.find((stop) => stop.name === name) ?? null
}

// For a <Select>: "Kenmore (GL), Fenway", plus an empty first choice.
export const STOP_OPTIONS = [
  { value: '', label: 'Choose a stop' },
  ...STOPS.map((stop) => ({
    value: stop.name,
    label: `${stop.name} (${stop.line}), ${stop.area}`,
  })),
]
