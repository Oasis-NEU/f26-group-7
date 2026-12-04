// Builds shared/stops.json, the T stations Espial covers (every Red,
// Orange, Blue and Green Line station, and the Mattapan trolley), from the
// MBTA's official API (https://api-v3.mbta.com, no key needed; MBTA data
// provided by MassDOT). The site and the engine read the saved file.
//
// Each station has: name, line (the badge shown), lines (every line it's
// on, for grouping menus), area (its neighborhood), lat, lng.
//
// Stations already in the file keep their line and area, so events saved
// with them don't change. A new station's area is its town outside Boston
// ("Cambridge", "Brookline"); inside Boston, its neighborhood ("Back Bay"),
// looked up once from OpenStreetMap's Nominatim (one request a second, as
// its usage policy asks; © OpenStreetMap contributors).
//
// Run it again only if the MBTA opens or renames a station:
//   npm run fetch-stops

import { readFile, writeFile } from 'node:fs/promises'

const API = 'https://api-v3.mbta.com'
const OUT = new URL('../shared/stops.json', import.meta.url)
const USER_AGENT =
  'Espial (student project; github.com/Oasis-NEU/f26-group-7)'

// MBTA route id -> Espial's line code. The Mattapan trolley is part of the
// Red Line (the MBTA brands it so), so its stops show "RL".
const ROUTES = {
  Red: 'RL',
  Mattapan: 'RL',
  Orange: 'OL',
  Blue: 'BL',
  'Green-B': 'GL B',
  'Green-C': 'GL C',
  'Green-D': 'GL D',
  'Green-E': 'GL E',
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function get(url) {
  const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT } })
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return response.json()
}

// The badge for a station on several lines: the heavier line first (Red,
// Orange, Blue), then Green, as its branch when there's only one.
export function mainLine(lines) {
  for (const line of ['RL', 'OL', 'BL']) if (lines.includes(line)) return line
  const green = lines.filter((line) => line.startsWith('GL'))
  return green.length === 1 ? green[0] : 'GL'
}

// OpenStreetMap's names that people don't use, and what they do say.
const PLAIN = { 'Fenway-Kenmore': 'Fenway' }

// A station's neighborhood ("Back Bay", "Allston").
async function neighborhood(lat, lng) {
  const url =
    'https://nominatim.openstreetmap.org/reverse?format=json&zoom=14' +
    `&lat=${lat}&lon=${lng}`
  const { address = {} } = await get(url)
  const name =
    address.neighbourhood ||
    address.suburb ||
    address.city_district ||
    address.city ||
    address.town ||
    'Boston'
  return PLAIN[name] ?? name
}

async function main() {
  const known = new Map(
    JSON.parse(await readFile(OUT, 'utf8')).map((stop) => [stop.name, stop]),
  )

  // Every station on every route, with the lines it's on.
  const stations = new Map()
  for (const [route, line] of Object.entries(ROUTES)) {
    const { data } = await get(
      `${API}/stops?filter[route]=${route}&fields[stop]=name,latitude,longitude,municipality`,
    )
    for (const stop of data) {
      const { name, latitude, longitude, municipality } = stop.attributes
      const station = stations.get(name) ?? {
        name,
        lines: [],
        town: municipality,
        lat: Number(latitude.toFixed(6)),
        lng: Number(longitude.toFixed(6)),
      }
      if (!station.lines.includes(line)) station.lines.push(line)
      stations.set(name, station)
    }
  }

  const stops = []
  for (const station of stations.values()) {
    const before = known.get(station.name)
    let area = before?.area
    if (!area && station.town && station.town !== 'Boston') area = station.town
    if (!area) {
      await sleep(1100) // Nominatim: at most one request a second
      area = await neighborhood(station.lat, station.lng)
    }
    stops.push({
      name: station.name,
      line: before?.line ?? mainLine(station.lines),
      lines: station.lines.sort(),
      area,
      lat: before?.lat ?? station.lat,
      lng: before?.lng ?? station.lng,
    })
  }
  stops.sort((a, b) => a.name.localeCompare(b.name))

  await writeFile(OUT, JSON.stringify(stops, null, 2) + '\n')
  console.log(`${stops.length} stations saved to shared/stops.json`)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error.message)
    process.exit(1)
  })
}
