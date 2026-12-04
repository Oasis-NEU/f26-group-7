// The page link previews and search engines get for /events/:id (see
// event.js): the event's title, when and where, and its photo, as the tags
// iMessage, Discord, Slack and others read, plus schema.org Event details
// for Google's event search. People get the normal site instead.
//
// Server functions run in plain Node, which needs ".js" on every import,
// so this only borrows dates.js (which imports nothing) from the site.
import { formatTime, longDate } from '../src/lib/dates.js'

// The columns used here (all public).
export const COLUMNS = [
  'id',
  'title',
  'description',
  'image_url',
  'venue',
  'address',
  'stop',
  'line',
  'start_at',
  'ends_at',
  'change_type',
  'change_new_start',
  'change_new_venue',
  'price_min',
  'price_max',
  'source_url',
  'kind',
].join(',')

// A row in the shape below (like the site's toEvent).
export function toEvent(row) {
  const date = (value) => (value ? new Date(value) : null)
  return {
    title: row.title,
    description: row.description,
    imageUrl: row.image_url,
    venue: row.venue,
    address: row.address,
    stop: row.stop,
    line: row.line,
    start: new Date(row.start_at),
    end: date(row.ends_at),
    change: row.change_type
      ? { type: row.change_type, newStart: date(row.change_new_start), newVenue: row.change_new_venue }
      : null,
    price:
      row.price_max == null
        ? null
        : { min: Number(row.price_min ?? row.price_max), max: Number(row.price_max) },
    sourceUrl: row.source_url,
    onView: row.kind === 'exhibition',
  }
}

// As in schedule.js: the new time or venue after a change of plans.
const actualStart = (event) => event.change?.newStart ?? event.start
const actualVenue = (event) =>
  event.change?.type === 'detour' ? event.change.newVenue : event.venue

const escape = (text) =>
  String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const STATUS = {
  cancelled: 'https://schema.org/EventCancelled',
  postponed: 'https://schema.org/EventPostponed',
  delayed: 'https://schema.org/EventRescheduled',
  early: 'https://schema.org/EventRescheduled',
}

// "Fri, Dec 5, 8 PM · The Middle East · near Central (RL)"
export function summary(event) {
  const start = actualStart(event)
  const venue = actualVenue(event)?.split('\n')[0].trim()
  const when = event.onView
    ? `On view through ${longDate(new Date(event.end.getTime() - 1))}`
    : `${longDate(start)}, ${formatTime(start)}`
  const cancelled = event.change?.type === 'cancelled' ? 'Cancelled · ' : ''
  return [
    `${cancelled}${when}`,
    venue,
    event.stop && `near ${event.stop}${event.line ? ` (${event.line})` : ''}`,
  ]
    .filter(Boolean)
    .join(' · ')
}

// schema.org Event, for Google's event search.
export function eventData(event, pageUrl) {
  const venue = actualVenue(event)?.split('\n')[0].trim()
  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: event.title,
    startDate: actualStart(event).toISOString(),
    ...(event.end && { endDate: event.end.toISOString() }),
    eventStatus: STATUS[event.change?.type] ?? 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: {
      '@type': 'Place',
      name: venue || event.stop,
      address: event.address || `Near ${event.stop} station, Boston, MA`,
    },
    ...(event.imageUrl && { image: [event.imageUrl] }),
    ...(event.description && { description: event.description }),
    url: pageUrl,
    ...(event.price && {
      offers: {
        '@type': 'Offer',
        price: event.price.min,
        priceCurrency: 'USD',
        url: event.sourceUrl || pageUrl,
      },
    }),
  }
}

// The whole page, from a row of the events table.
export function previewPage(row, pageUrl) {
  const event = toEvent(row)
  const title = `${event.title} · Espial`
  const description = summary(event)
  // In a <script>, "</" could end it early.
  const data = JSON.stringify(eventData(event, pageUrl)).replace(/</g, '\\u003c')
  const image = event.imageUrl
    ? `<meta property="og:image" content="${escape(event.imageUrl)}" />
    <meta name="twitter:card" content="summary_large_image" />`
    : '<meta name="twitter:card" content="summary" />'
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>${escape(title)}</title>
    <meta name="description" content="${escape(description)}" />
    <meta property="og:site_name" content="Espial" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${escape(pageUrl)}" />
    <meta property="og:title" content="${escape(event.title)}" />
    <meta property="og:description" content="${escape(description)}" />
    ${image}
    <link rel="canonical" href="${escape(pageUrl)}" />
    <script type="application/ld+json">${data}</script>
  </head>
  <body>
    <h1>${escape(event.title)}</h1>
    <p>${escape(description)}</p>
    ${event.description ? `<p>${escape(event.description)}</p>` : ''}
    <p><a href="${escape(pageUrl)}">See it on Espial</a></p>
  </body>
</html>
`
}
