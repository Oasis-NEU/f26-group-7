import { afterEach, describe, expect, it, vi } from 'vitest'
import { GET } from './event.js'
import { eventData, previewPage, summary, toEvent } from './_preview.js'

const row = {
  id: 42,
  title: 'Jazz <Night> & "Friends"',
  description: 'A trio in the basement.',
  image_url: 'https://abc.supabase.co/storage/v1/object/public/event-images/jambase/x',
  venue: 'The Middle East',
  address: '472 Massachusetts Ave, Cambridge',
  stop: 'Central',
  line: 'RL',
  start_at: '2026-12-06T01:00:00Z', // Sat, Dec 5, 8 PM in Boston
  ends_at: null,
  change_type: null,
  change_new_start: null,
  change_new_venue: null,
  price_min: 15,
  price_max: 20,
  source_url: 'https://tickets.example.com/42',
  kind: 'event',
}
const PAGE = 'https://espial-boston.vercel.app/events/42'

describe('the link preview', () => {
  it('says when and where, in Boston time', () => {
    expect(summary(toEvent(row))).toBe(
      'Sat, Dec 5, 8 PM · The Middle East · near Central (RL)',
    )
  })

  it('has the tags previews read, safely escaped', () => {
    const html = previewPage(row, PAGE)
    expect(html).toContain(
      '<meta property="og:title" content="Jazz &lt;Night&gt; &amp; &quot;Friends&quot;" />',
    )
    expect(html).toContain(`<meta property="og:image" content="${row.image_url}" />`)
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />')
    expect(html).toContain(`<link rel="canonical" href="${PAGE}" />`)
    expect(html).not.toContain('<Night>')
  })

  it('describes the event for Google, and can’t be broken out of', () => {
    const html = previewPage({ ...row, title: '</script><script>alert(1)</script>' }, PAGE)
    const script = html.match(/<script type="application\/ld\+json">(.*)<\/script>/)[1]
    expect(script).not.toContain('</script>')
    const data = JSON.parse(script)
    expect(data).toMatchObject({
      '@type': 'Event',
      startDate: '2026-12-06T01:00:00.000Z',
      eventStatus: 'https://schema.org/EventScheduled',
      location: { name: 'The Middle East', address: '472 Massachusetts Ave, Cambridge' },
      offers: { price: 15, priceCurrency: 'USD', url: 'https://tickets.example.com/42' },
    })
  })

  it('says when plans changed', () => {
    const moved = { ...row, change_type: 'cancelled' }
    expect(eventData(toEvent(moved), PAGE).eventStatus).toBe(
      'https://schema.org/EventCancelled',
    )
    expect(previewPage(moved, PAGE)).toContain('Cancelled · Sat, Dec 5, 8 PM')
  })
})

describe('the preview function', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('looks up a published event with the public key', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://abc.supabase.co')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'public-key')
    const fetch = vi.fn(async () => ({ ok: true, json: async () => [row] }))
    vi.stubGlobal('fetch', fetch)
    const response = await GET(new Request('https://espial-boston.vercel.app/api/event?id=42'))
    expect(response.status).toBe(200)
    expect(await response.text()).toContain('og:title')
    const [url, options] = fetch.mock.calls[0]
    expect(url).toMatch(/^https:\/\/abc\.supabase\.co\/rest\/v1\/events\?id=eq\.42&status=eq\.published/)
    expect(options.headers.apikey).toBe('public-key')
  })

  it('answers a plain page for anything else', async () => {
    const fetch = vi.fn(async () => ({ ok: true, json: async () => [] }))
    vi.stubGlobal('fetch', fetch)
    expect((await GET(new Request('https://x.app/api/event?id=1;drop'))).status).toBe(404)
    expect(fetch).not.toHaveBeenCalled()
    expect((await GET(new Request('https://x.app/api/event?id=7'))).status).toBe(404)
  })
})
