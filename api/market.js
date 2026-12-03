/**
 * Serves /data/market from this origin, trying OANDA (when a token is set), the public
 * chart feed (metals rebased to spot), a stored copy, then a second keyless venue.
 * A function, not a rewrite: the public feed refuses requests without a browser user-agent.
 * An unknown ticker answers 404; a known one no upstream could price says so in `error`.
 */

import {
  oandaInstrumentFor,
  oandaQuery,
  toChartPayload,
} from '../src/utils/markets/OANDAUtility.js'
import { readSpotMetal, rebaseToSpot } from '../lib/services/markets/SpotMetalService.js'
import {
  FALLBACK_SYMBOLS,
  readFallbackQuotes,
  toQuotePayload,
} from '../lib/services/markets/QuoteFallbackService.js'
import {
  readFallbackSeries,
  toSeriesPayload,
} from '../lib/services/markets/SeriesFallbackService.js'

// Two hosts meter separately, so a refusal from one is retried on the other.
const CHART_HOSTS = [
  'https://query1.finance.yahoo.com/v8/finance/chart',
  'https://query2.finance.yahoo.com/v8/finance/chart',
]
const SEED = 'https://fc.yahoo.com/'
const CRUMB = 'https://query2.finance.yahoo.com/v1/test/getcrumb'

/** Sent so the upstream serves the request rather than throttling it. */
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36'

// Edge cache seconds per interval: re-reading before a bar closes only earns refusals.
const EDGE_SECONDS = { '5m': 60, '15m': 300, '1h': 900, '1d': 3600 }

// A day of stale-while-revalidate, so an upstream refusal serves a stale chart, not an empty one.
const STALE_SECONDS = 86_400

// Short enough for the desk's one-minute poll to refresh, long enough to reuse on a quick revisit.
const BROWSER_SECONDS = 30

function cacheControlFor(params) {
  const fresh = EDGE_SECONDS[params?.get('interval')] ?? 60
  return `public, max-age=${BROWSER_SECONDS}, s-maxage=${fresh}, stale-while-revalidate=${STALE_SECONDS}`
}

/**
 * Last payload per query, so a warm instance can serve a chart the upstream now refuses.
 * Each entry keeps its read time: the desk mints entry prices from it, so its age must be known.
 */
const lastGood = new Map()

// Every instrument at every timeframe, with room to grow; lower evicts entries a refusal needs.
const LAST_GOOD_LIMIT = 192

/** How long one bar of each interval runs, which is what age is measured in. */
const BAR_SECONDS = { '5m': 300, '15m': 900, '1h': 3600, '1d': 86_400 }

// Max age of a stored copy, in bars of its own interval; older is a different market.
const STALE_BARS = 3

function barSeconds(params) {
  return BAR_SECONDS[params?.get('interval')] ?? 900
}

function rememberPayload(key, payload) {
  if (lastGood.size >= LAST_GOOD_LIMIT && !lastGood.has(key)) {
    lastGood.delete(lastGood.keys().next().value)
  }
  lastGood.set(key, { payload, at: Date.now() })
}

/**
 * The stored copy marked `meta.stale` with `meta.staleSeconds`, or null once it is past
 * STALE_BARS. The desk will not mint a call from a stale read but still scores against it.
 */
function stalePayload(key, params) {
  const held = lastGood.get(key)
  const result = held?.payload?.chart?.result?.[0]
  if (!result) return null

  const age = Math.round((Date.now() - held.at) / 1000)
  if (age > barSeconds(params) * STALE_BARS) {
    lastGood.delete(key)
    return null
  }

  return {
    ...held.payload,
    chart: {
      ...held.payload.chart,
      result: [
        {
          ...result,
          meta: { ...result.meta, stale: true, staleSeconds: age, degraded: true },
        },
      ],
    },
  }
}

// Futures tickers that stand in for spot metals, and what the rebased series is called.
const SPOT_REBASED = {
  'GC=F': { metal: 'XAU', symbol: 'XAU/USD', exchangeName: 'Spot (COMEX basis)' },
  'SI=F': { metal: 'XAG', symbol: 'XAG/USD', exchangeName: 'Spot (COMEX basis)' },
}

// The upstream refuses some addresses without a session (cookie plus crumb); kept until refused.
let session = null

async function openSession() {
  const seed = await fetch(SEED, { headers: { 'User-Agent': USER_AGENT } })
  const cookie = (seed.headers.getSetCookie?.() ?? [])
    .map((entry) => entry.split(';')[0])
    .join('; ')
  if (!cookie) return null
  const minted = await fetch(CRUMB, { headers: { 'User-Agent': USER_AGENT, Cookie: cookie } })
  const crumb = minted.ok ? (await minted.text()).trim() : ''
  return { cookie, crumb }
}

function chartUrl(host, symbol, params, crumb) {
  const query = new URLSearchParams(params)
  if (crumb) query.set('crumb', crumb)
  return `${host}/${encodeURIComponent(symbol)}?${query}`
}

// A token works on only one of these hosts: practice or live.
const OANDA_HOSTS = {
  practice: 'https://api-fxpractice.oanda.com',
  live: 'https://api-fxtrade.oanda.com',
}

/**
 * The host the token belongs to: the named OANDA_ENV is tried first, the other host once on a
 * credential refusal, and whichever answers is kept for the instance's life.
 */
let oandaHost = null

function namedOandaHost() {
  return OANDA_HOSTS[process.env.OANDA_ENV] ?? OANDA_HOSTS.live
}

/** The statuses that mean the credential was refused rather than the request. */
const UNAUTHORIZED = new Set([401, 403])

/**
 * The keyed feed's answer, or the reason this request is not its to serve.
 *
 * @returns {Promise<{ok:true, payload:object, host:string}|{ok:false, reason:string}>}
 */
async function readOanda(symbol, params) {
  const token = process.env.OANDA_API_TOKEN
  if (!token) return { ok: false, reason: 'no token on the host' }
  const instrument = oandaInstrumentFor(symbol)
  if (!instrument) return { ok: false, reason: 'OANDA lists no instrument for this ticker' }
  const query = oandaQuery({ interval: params.get('interval'), range: params.get('range') })
  if (!query) return { ok: false, reason: 'no OANDA translation for this interval and range' }

  const headers = { Authorization: `Bearer ${token}`, 'Accept-Datetime-Format': 'UNIX' }
  const candlesUrl = (host, granularity, count) =>
    `${host}/v3/instruments/${instrument}/candles?granularity=${granularity}&count=${count}&price=M`

  // The daily pair supplies the prior close and day range for the quote meta.
  const wantsDaily = query.granularity !== 'D' || query.count < 2

  const attempt = async (host) => {
    const [series, daily] = await Promise.all([
      fetch(candlesUrl(host, query.granularity, query.count), { headers }),
      wantsDaily ? fetch(candlesUrl(host, 'D', 2), { headers }) : null,
    ])
    if (!series.ok) return { status: series.status }
    const seriesBody = await series.json()
    const dailyBody = daily?.ok ? await daily.json() : null
    const candles = seriesBody?.candles ?? []
    // No bars: let the venues below answer, and keep an empty chart out of the edge cache.
    if (candles.length === 0) return { status: 200, empty: true }
    return {
      status: 200,
      payload: toChartPayload({
        instrument,
        candles,
        dailyCandles: dailyBody?.candles ?? (wantsDaily ? [] : candles),
      }),
    }
  }

  try {
    const first = oandaHost ?? namedOandaHost()
    let answer = await attempt(first)
    if (answer.payload) {
      oandaHost = first
      return { ok: true, payload: answer.payload, host: first }
    }

    // Try the other host once, and only when the credential was refused.
    const other = first === OANDA_HOSTS.live ? OANDA_HOSTS.practice : OANDA_HOSTS.live
    if (oandaHost == null && UNAUTHORIZED.has(answer.status)) {
      answer = await attempt(other)
      if (answer.payload) {
        oandaHost = other
        return { ok: true, payload: answer.payload, host: other }
      }
    }
    if (answer.empty) return { ok: false, reason: 'OANDA answered with no bars' }
    return { ok: false, reason: `OANDA answered ${answer.status}` }
  } catch (error) {
    return { ok: false, reason: String(error?.message ?? error) }
  }
}

/** The statuses that mean the request was turned away rather than answered. */
const REFUSED = new Set([401, 403, 429])

// Too many requests: a session cannot fix it and makes it worse.
const THROTTLED = 429

// Retrying during a throttle earns the next one.
const COOLDOWN_MS = 60_000

let coolingUntil = 0

/**
 * One read of the public feed: bare request first (a replayed crumb is refused more often), a
 * session only after a credential refusal, and a throttle ends the read.
 */
async function readChart(symbol, params) {
  if (Date.now() < coolingUntil) return null

  let refusal = null
  for (const host of CHART_HOSTS) {
    const bare = await fetch(chartUrl(host, symbol, params, null), {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    })
    if (!REFUSED.has(bare.status)) return bare
    refusal = bare
    if (bare.status === THROTTLED) {
      coolingUntil = Date.now() + COOLDOWN_MS
      return refusal
    }

    if (!session) session = await openSession()
    if (!session?.cookie) continue
    const withSession = await fetch(chartUrl(host, symbol, params, session.crumb), {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', Cookie: session.cookie },
    })
    if (!REFUSED.has(withSession.status)) return withSession
    // A refusal can mean a stale session, so drop it before the next host.
    session = null
    refusal = withSession
    if (withSession.status === THROTTLED) {
      coolingUntil = Date.now() + COOLDOWN_MS
      return refusal
    }
  }
  return refusal
}

// Desk timeframes start at 15 minutes, so a 5-minute request is a quote, not a series.
const QUOTE_INTERVAL = '5m'

/** Everything the edge and the stored copy are keyed on. */
function queryKey(symbol, params) {
  return `${symbol}|${params.get('interval') ?? ''}|${params.get('range') ?? ''}`
}

// False for a ticker no upstream carries (XAUUSD is the registry name; callers ask for GC=F),
// so it answers 404 instead of looking like an outage.
function isServedSymbol(symbol) {
  return Boolean(oandaInstrumentFor(symbol)) || Boolean(FALLBACK_SYMBOLS[symbol])
}

/**
 * A valid, empty chart response with a reason in `error` (null on good answers).
 * Not a 5xx: the browser reporter files every 5xx as a defect.
 */
function chartError(code, description) {
  return { chart: { result: [], error: { code, description } } }
}

// A failure is cached for 30 seconds: one upstream try per refusal stretch, priced again soon after.
const FAILURE_CACHE = 'public, max-age=0, s-maxage=30'

function sendPayload(response, payload, { status = 200, cache = null } = {}) {
  response.status(status)
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  response.setHeader('Cache-Control', cache ?? 'no-store')
  response.send(JSON.stringify(payload))
}

// Logs every request OANDA did not answer, with each tier tried and why it failed.
function note(symbol, params, tier, tried) {
  if (tier === 'oanda') return
  console.warn(
    `market ${JSON.stringify({
      symbol,
      interval: params.get('interval') ?? null,
      range: params.get('range') ?? null,
      tier,
      tried,
    })}`
  )
}

/** Marks the served payload with which tier answered it. */
function tagPayload(payload, tier) {
  const result = payload?.chart?.result?.[0]
  if (!result) return payload
  return {
    ...payload,
    chart: {
      ...payload.chart,
      result: [{ ...result, meta: { ...result.meta, feedTier: tier, degraded: tier !== 'oanda' } }],
    },
  }
}

export default async function handler(request, response) {
  const url = new URL(request.url, `https://${request.headers.host}`)
  const symbol = url.searchParams.get('symbol')
  if (!symbol) {
    response.status(400).json({ error: 'No symbol given.' })
    return
  }
  url.searchParams.delete('symbol')
  const key = queryKey(symbol, url.searchParams)

  // Checked before any request, so an unknown ticker cannot trip the public feed's cooldown.
  if (!isServedSymbol(symbol)) {
    note(symbol, url.searchParams, 'none', [{ tier: 'registry', reason: 'no upstream carries it' }])
    sendPayload(
      response,
      chartError('Not Found', `No upstream behind this feed carries ${symbol}.`),
      { status: 404 }
    )
    return
  }

  const tried = []
  try {
    const keyed = await readOanda(symbol, url.searchParams)
    if (keyed.ok) {
      const served = tagPayload(keyed.payload, 'oanda')
      rememberPayload(key, served)
      sendPayload(response, served, { cache: cacheControlFor(url.searchParams) })
      return
    }
    tried.push({ tier: 'oanda', reason: keyed.reason })

    const upstream = await readChart(symbol, url.searchParams)
    const body = upstream ? await upstream.text() : ''
    let payload = null
    if (upstream?.ok) {
      try {
        payload = JSON.parse(body)
      } catch (error) {
        tried.push({ tier: 'public', reason: `unparseable body: ${error?.message ?? error}` })
      }
    } else {
      tried.push({
        tier: 'public',
        reason: upstream ? `answered ${upstream.status}` : 'cooling down or unreachable',
      })
    }

    if (payload?.chart?.result?.[0]) {
      // A metal is served on the spot scale or not at all; with no spot print, fall through to
      // the venues below, which quote metals as spot.
      const naming = SPOT_REBASED[symbol]
      const served = naming
        ? rebaseToSpot(payload, await readSpotMetal(naming.metal), naming)
        : payload
      if (served) {
        const tagged = tagPayload(served, 'public')
        rememberPayload(key, tagged)
        note(symbol, url.searchParams, 'public', tried)
        sendPayload(response, tagged, { cache: cacheControlFor(url.searchParams) })
        return
      }
      tried.push({ tier: 'public', reason: 'no spot print to rebase the metal against' })
    } else if (payload) {
      tried.push({ tier: 'public', reason: 'answered with no chart' })
    }

    // A chart read a minute ago beats an empty one, as long as it is marked stale.
    const stale = stalePayload(key, url.searchParams)
    if (stale) {
      note(symbol, url.searchParams, 'stale', tried)
      sendPayload(response, stale)
      return
    }
    tried.push({ tier: 'stale', reason: 'nothing held for this query' })

    // The second venue's history spans less at coarse intervals: a short chart beats none.
    const interval = url.searchParams.get('interval')
    const bars = await readFallbackSeries(symbol, interval)
    if (bars) {
      note(symbol, url.searchParams, 'venue-series', tried)
      sendPayload(response, tagPayload(toSeriesPayload(bars, symbol), 'venue-series'), {
        cache: cacheControlFor(url.searchParams),
      })
      return
    }
    tried.push({ tier: 'venue-series', reason: 'no bars at either range' })

    // The venue's price service can still answer a quote when it has no bars.
    if (interval === QUOTE_INTERVAL) {
      const quotes = await readFallbackQuotes()
      if (quotes[symbol]) {
        note(symbol, url.searchParams, 'venue-quote', tried)
        sendPayload(response, tagPayload(toQuotePayload(quotes[symbol], symbol), 'venue-quote'), {
          cache: cacheControlFor(url.searchParams),
        })
        return
      }
      tried.push({ tier: 'venue-quote', reason: 'the venue quoted nothing for this ticker' })
    }

    // A carried instrument that no upstream priced: a real refusal, stated in `error`.
    note(symbol, url.searchParams, 'none', tried)
    sendPayload(
      response,
      chartError('Unavailable', `No upstream could price ${symbol} right now.`),
      { cache: FAILURE_CACHE }
    )
  } catch (error) {
    const stale = stalePayload(key, url.searchParams)
    if (stale) {
      note(symbol, url.searchParams, 'stale', [
        ...tried,
        { tier: 'handler', reason: String(error?.message ?? error) },
      ])
      sendPayload(response, stale)
      return
    }
    note(symbol, url.searchParams, 'none', [
      ...tried,
      { tier: 'handler', reason: String(error?.message ?? error) },
    ])
    sendPayload(response, chartError('Unavailable', `The feed failed while reading ${symbol}.`), {
      cache: FAILURE_CACHE,
    })
  }
}
