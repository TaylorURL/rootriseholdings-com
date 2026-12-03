/**
 * Every read goes through `/data/market`, one chart shape whatever upstream filled it. A failed
 * read returns a reason, not null, so "no data" and "could not reach the feed" stay apart.
 */

/** Where the browser reaches the proxied chart endpoint. */
const MARKET_PATH = '/data/market'

// '' in the browser (paths resolve against the page). The sweep runs on the server, with no
// page, so it sets the site's origin once at startup.
let feedOrigin = ''

/** @param {string} origin - an absolute origin, or '' to resolve relatively */
export function setFeedOrigin(origin) {
  feedOrigin = origin ? origin.replace(/\/$/, '') : ''
}

/** Desk timeframe to the interval and lookback that fills a readable series. */
const TIMEFRAME_QUERY = {
  '15m': { interval: '15m', range: '5d' },
  '1H': { interval: '1h', range: '1mo' },
  '4H': { interval: '1h', range: '3mo' },
  Daily: { interval: '1d', range: '1y' },
}

// The chart shape has no 4H interval, so four 1-hour bars are folded into one.
export const FOLD_TO_4H = 4

function toNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

// Drops bars missing any of their four prices instead of patching them.
export function toCandles(result) {
  const stamps = result?.timestamp ?? []
  const quote = result?.indicators?.quote?.[0] ?? {}
  const candles = []
  for (let index = 0; index < stamps.length; index += 1) {
    const open = toNumber(quote.open?.[index])
    const high = toNumber(quote.high?.[index])
    const low = toNumber(quote.low?.[index])
    const close = toNumber(quote.close?.[index])
    if (open == null || high == null || low == null || close == null) continue
    candles.push({
      time: stamps[index] * 1000,
      open,
      high,
      low,
      close,
      volume: toNumber(quote.volume?.[index]) ?? 0,
    })
  }
  return candles
}

/** Folds a series into groups of `size` bars, oldest first. */
export function foldCandles(candles, size) {
  const folded = []
  for (let index = 0; index < candles.length; index += size) {
    const group = candles.slice(index, index + size)
    if (!group.length) continue
    folded.push({
      time: group[0].time,
      open: group[0].open,
      close: group[group.length - 1].close,
      high: Math.max(...group.map((candle) => candle.high)),
      low: Math.min(...group.map((candle) => candle.low)),
      volume: group.reduce((sum, candle) => sum + candle.volume, 0),
    })
  }
  return folded
}

// Why a read gave no series: only as fine as what a caller does differently. `detail` carries
// the upstream's own words.
export const FEED_REASONS = {
  /** The request did not come back at all - no network, or the host refused it. */
  unreachable: 'unreachable',
  /** The feed answered with a status that is not a success. */
  refused: 'refused',
  /** The feed answered, and said it could not price this instrument. */
  unpriced: 'unpriced',
  /** The body was not the chart shape, so there is nothing to read out of it. */
  unreadable: 'unreadable',
  /** Bars came back, but too few of them to read structure off. */
  short: 'short',
  /** The desk asks for a timeframe the feed has no query for. */
  untimed: 'untimed',
}

/** What each reason says on a surface, in the desk's own words. */
const FEED_SENTENCES = {
  unreachable: 'The market feed could not be reached.',
  refused: 'The market feed refused the request.',
  unpriced: 'The market feed has no price for this instrument right now.',
  unreadable: 'The market feed answered with something that is not a chart.',
  short: 'The market feed returned too little history to read structure from.',
  untimed: 'This timeframe is not one the feed is asked for.',
}

/**
 * One sentence a reader can act on, for a failed read.
 *
 * @param {{reason?:string, detail?:string}} [failure] - from a feed read
 * @returns {string}
 */
export function describeFeedFailure(failure) {
  return FEED_SENTENCES[failure?.reason] ?? 'The market feed did not answer.'
}

const failed = (reason, detail = null) => ({ ok: false, reason, detail })

/**
 * One chart request, returning the meta block and the parsed series.
 *
 * @param {string} providerSymbol - registry ticker, e.g. GC=F or ^NDX
 * @param {object} query
 * @param {string} query.interval
 * @param {string} query.range
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ok:true, meta:object, candles:object[]}|{ok:false, reason:string, detail:string|null}>}
 */
export async function fetchChart(providerSymbol, { interval, range }, signal) {
  const url = `${feedOrigin}${MARKET_PATH}/${encodeURIComponent(providerSymbol)}?interval=${interval}&range=${range}`
  let response
  try {
    response = await fetch(url, { signal })
  } catch (error) {
    return failed(FEED_REASONS.unreachable, String(error?.message ?? error))
  }
  if (!response.ok) return failed(FEED_REASONS.refused, `the feed answered ${response.status}`)

  let payload
  try {
    payload = await response.json()
  } catch (error) {
    return failed(FEED_REASONS.unreadable, String(error?.message ?? error))
  }

  // The feed fills `error` when it carries the ticker but cannot price it; an answer with
  // neither a result nor an error is unreadable.
  const stated = payload?.chart?.error
  const result = payload?.chart?.result?.[0]
  if (!result?.meta) {
    if (stated) {
      return failed(FEED_REASONS.unpriced, stated.description ?? stated.code ?? null)
    }
    return failed(FEED_REASONS.unreadable, 'the answer carried no chart')
  }
  // Seconds behind, when the feed answered from memory. Anything that sets a price from the
  // last close must check it, since a stored series looks like a fresh one.
  const stale = Number.isFinite(result.meta.staleSeconds)
    ? result.meta.staleSeconds
    : result.meta.stale
      ? Infinity
      : null
  return { ok: true, meta: result.meta, candles: toCandles(result), stale }
}

function highestOf(candles, key) {
  if (!candles.length) return null
  return candles.reduce(
    (best, candle) => (candle[key] > best ? candle[key] : best),
    candles[0][key]
  )
}

function lowestOf(candles, key) {
  if (!candles.length) return null
  return candles.reduce(
    (best, candle) => (candle[key] < best ? candle[key] : best),
    candles[0][key]
  )
}

/**
 * @typedef {object} Quote
 * @property {number} price
 * @property {number|null} previousClose
 * @property {number|null} change
 * @property {number|null} changePct
 * @property {number|null} high
 * @property {number|null} low
 * @property {string|null} currency
 * @property {string|null} exchange
 * @property {number|null} marketTime
 * @property {string} providerSymbol
 * @property {object[]} intraday
 */

/**
 * The current price for one instrument, its venue, and the intraday bars (for sparklines).
 * The day's high and low come from the feed when it sends them, else from the bars.
 *
 * @returns {Promise<Quote|null>}
 */
export async function fetchQuote(providerSymbol, signal) {
  const chart = await fetchChart(providerSymbol, { interval: '5m', range: '1d' }, signal)
  if (!chart.ok) return null
  const { meta, candles } = chart
  const price = toNumber(meta.regularMarketPrice) ?? candles[candles.length - 1]?.close
  if (price == null) return null
  const previousClose = toNumber(meta.chartPreviousClose) ?? toNumber(meta.previousClose)
  const high = toNumber(meta.regularMarketDayHigh) ?? highestOf(candles, 'high')
  const low = toNumber(meta.regularMarketDayLow) ?? lowestOf(candles, 'low')
  return {
    price,
    previousClose,
    change: previousClose == null ? null : price - previousClose,
    changePct: previousClose ? ((price - previousClose) / previousClose) * 100 : null,
    high,
    low,
    currency: meta.currency ?? null,
    exchange: meta.fullExchangeName ?? meta.exchangeName ?? null,
    marketTime: meta.regularMarketTime ? meta.regularMarketTime * 1000 : null,
    // Show the name the feed answered under (spot XAU_USD for a GC=F request).
    providerSymbol: meta.symbol ?? providerSymbol,
    intraday: candles,
  }
}

/**
 * @typedef {object} SeriesFound
 * @property {true} ok
 * @property {object[]} candles
 * @property {string} providerSymbol
 * @property {string|null} exchange
 * @property {number|null} stale - seconds behind when served from memory, null when live
 */

/**
 * A candle series at one of the desk's timeframes.
 *
 * @param {string} providerSymbol
 * @param {'15m'|'1H'|'4H'|'Daily'} timeframe
 * @param {AbortSignal} [signal]
 * @returns {Promise<SeriesFound|{ok:false, reason:string, detail:string|null}>}
 */
export async function fetchSeries(providerSymbol, timeframe, signal) {
  const query = TIMEFRAME_QUERY[timeframe]
  if (!query) return failed(FEED_REASONS.untimed, timeframe)
  const chart = await fetchChart(providerSymbol, query, signal)
  if (!chart.ok) return chart
  // Fewer than two bars is "short", not "missing": short waits on the market, missing on the feed.
  if (chart.candles.length < 2) return failed(FEED_REASONS.short, `${chart.candles.length} bars`)
  const candles = timeframe === '4H' ? foldCandles(chart.candles, FOLD_TO_4H) : chart.candles
  return {
    ok: true,
    candles,
    providerSymbol: chart.meta.symbol ?? providerSymbol,
    exchange: chart.meta.fullExchangeName ?? chart.meta.exchangeName ?? null,
    stale: chart.stale,
  }
}
