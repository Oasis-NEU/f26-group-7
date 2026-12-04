// /events/:id for link previews and search engines (vercel.json sends only
// them here; people get the site itself). Looks the event up with the
// site's public key, so only published events show, and answers with
// _preview.js's page. Anything else (no such event, the database down)
// gets a plain page linking to Espial.
import { COLUMNS, previewPage } from './_preview.js'

const FALLBACK = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Espial</title>
    <meta property="og:title" content="Espial: small events near the T" />
    <meta property="og:description" content="Shows, art, talks, thrift and more in Boston, a short walk from your T stop." />
  </head>
  <body><p><a href="/">Espial: small events near the T</a></p></body>
</html>
`

function page(html, status = 200) {
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      // Shared caches keep it 5 minutes, so a busy link doesn't ask the
      // database every time.
      'Cache-Control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=600',
    },
  })
}

export async function GET(request) {
  const url = new URL(request.url)
  const id = url.searchParams.get('id') ?? ''
  if (!/^\d{1,12}$/.test(id)) return page(FALLBACK, 404)

  const base = process.env.VITE_SUPABASE_URL
  const key = process.env.VITE_SUPABASE_ANON_KEY
  try {
    const response = await fetch(
      `${new URL(base).origin}/rest/v1/events?id=eq.${id}&status=eq.published&select=${COLUMNS}`,
      { headers: { apikey: key, Authorization: `Bearer ${key}` } },
    )
    const [row] = response.ok ? await response.json() : []
    if (!row) return page(FALLBACK, 404)
    return page(previewPage(row, `${url.origin}/events/${id}`))
  } catch {
    return page(FALLBACK, 503)
  }
}
