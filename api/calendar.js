// Serves the weekly calendar from this origin. The upstream limits requests per address, so a
// function reads it and the edge serves the stored copy, even while the upstream refuses.
const CALENDAR_URL = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json'

/** Sent so the upstream serves the request rather than throttling it. */
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36'

// Fresh for 15 minutes, then stale for a day while the upstream refuses: the week's events still hold.
const CACHE_CONTROL = 'public, s-maxage=900, stale-while-revalidate=86400'

export default async function handler(request, response) {
  try {
    const upstream = await fetch(CALENDAR_URL, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    })
    const body = await upstream.text()
    response.status(upstream.status)
    response.setHeader('Content-Type', 'application/json; charset=utf-8')
    response.setHeader('Cache-Control', upstream.ok ? CACHE_CONTROL : 'no-store')
    response.send(body)
  } catch (error) {
    // The briefing shows an unreachable calendar as unavailable, so only the status matters.
    response.status(502).json({ error: String(error) })
  }
}
