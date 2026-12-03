/**
 * Candle history from the second venue, for when the chart feed refuses. It prints 5-minute
 * bars over a few sessions and daily bars over a year or two; the finer one is folded up to the
 * interval asked for, so a refusal gives a shorter chart, not an empty one.
 */

import { FALLBACK_SYMBOLS, VENUE_NAMES } from './QuoteFallbackService.js'

const CHART_URL = 'https://webql-redesign.cnbcfm.com/graphql'

const CHART_QUERY =
  'query getQuoteChartData($symbol: String!, $timeRange: String!) ' +
  '{ chartData(symbol: $symbol, timeRange: $timeRange) ' +
  '{ priceBars { tradeTime open high low close volume } } }'

/** Sent because the venue answers an empty body to a request without one. */
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36'

const MINUTE_MS = 60_000

/**
 * The venue ranges to read for each interval, and the bucket to fold bars into (null: already
 * at that interval). Two ranges each, because the venue's gaps vary by instrument and range;
 * the second is read only when the first comes back empty.
 */
const SERIES_PLAN = {
  '5m': { ranges: ['5D', '1D'], bucketMs: 5 * MINUTE_MS },
  '15m': { ranges: ['5D', '1D'], bucketMs: 15 * MINUTE_MS },
  '1h': { ranges: ['5D', '1D'], bucketMs: 60 * MINUTE_MS },
  '1d': { ranges: ['1Y', '5Y'], bucketMs: null },
}

/** One read serves this instrument and range for this long. */
const TTL_MS = 60_000

// Every instrument at both ranges, with room to grow; lower drops a series the next reader needs.
const CACHE_LIMIT = 96

const cache = new Map()

function remember(key, bars) {
  if (cache.size >= CACHE_LIMIT && !cache.has(key)) cache.delete(cache.keys().next().value)
  cache.set(key, { at: Date.now(), bars })
}

// Bars are stamped in New York time with no zone. The offset (4 or 5 hours) must come from the
// calendar, or every session draws an hour out.
const NEW_YORK = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  hour12: false,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

/** How far New York stood from UTC at a given instant, in milliseconds. */
function offsetAt(utcMs) {
  const parts = NEW_YORK.formatToParts(new Date(utcMs))
  const field = (type) => Number(parts.find((part) => part.type === type)?.value)
  // Midnight formats as hour 24 in some builds, which is the same instant.
  const asUtc = Date.UTC(
    field('year'),
    field('month') - 1,
    field('day'),
    field('hour') % 24,
    field('minute'),
    field('second')
  )
  return asUtc - utcMs
}

/**
 * `YYYYMMDDHHMMSS` in New York to epoch milliseconds. Two passes: the second corrects the
 * offset for the hour around a clock change.
 *
 * @param {string} stamp
 * @returns {number|null} null when the stamp is not the shape the venue sends
 */
export function tradeTimeToEpoch(stamp) {
  if (typeof stamp !== 'string' || !/^\d{14}$/.test(stamp)) return null
  const naive = Date.UTC(
    Number(stamp.slice(0, 4)),
    Number(stamp.slice(4, 6)) - 1,
    Number(stamp.slice(6, 8)),
    Number(stamp.slice(8, 10)),
    Number(stamp.slice(10, 12)),
    Number(stamp.slice(12, 14))
  )
  if (!Number.isFinite(naive)) return null
  const firstPass = naive - offsetAt(naive)
  return naive - offsetAt(firstPass)
}

function toNumber(text) {
  if (typeof text === 'number') return Number.isFinite(text) ? text : null
  if (typeof text !== 'string') return null
  const value = Number(text.replace(/,/g, ''))
  return Number.isFinite(value) ? value : null
}

// A price, or null where the venue sent none. Zero means "missing" here (silver's day range
// reads 0.00 for hours). Volume is parsed as is, because zero volume is real.
function toPrice(text) {
  const value = toNumber(text)
  return value === 0 ? null : value
}

/** How many decimal places the venue printed a figure to. */
function decimalsOf(text) {
  const printed = String(text)
  const point = printed.indexOf('.')
  return point === -1 ? 0 : printed.length - point - 1
}

/**
 * True when the last row is the venue's quote row, not a bar. Every response adds one, unmarked,
 * holding the whole session's range, and scoring against it would hit almost any level.
 * It gives itself away by repeating the previous bar's time (daily range) or by printing more
 * or fewer decimals than the bars around it.
 */
function endsWithQuoteRow(entries) {
  if (entries.length < 2) return false
  const last = entries[entries.length - 1]
  if (last.bar.time <= entries[entries.length - 2].bar.time) return true
  const printed = new Set()
  for (let index = 0; index < entries.length - 1; index += 1) {
    for (const width of entries[index].decimals) printed.add(width)
  }
  return printed.size === 1 && last.decimals.some((width) => !printed.has(width))
}

/**
 * The venue's rows to bars, oldest first. A bar missing any price is dropped, not patched.
 *
 * @param {object[]} rows
 * @returns {{time:number, open:number, high:number, low:number, close:number, volume:number}[]}
 */
export function normalizeBars(rows) {
  const entries = []
  for (const row of rows ?? []) {
    const time = tradeTimeToEpoch(row?.tradeTime)
    const open = toPrice(row?.open)
    const high = toPrice(row?.high)
    const low = toPrice(row?.low)
    const close = toPrice(row?.close)
    if (time == null || open == null || high == null || low == null || close == null) continue
    entries.push({
      bar: { time, open, high, low, close, volume: toNumber(row?.volume) ?? 0 },
      decimals: [row.open, row.high, row.low, row.close].map(decimalsOf),
    })
  }
  // Stable sort: a quote row tied with the bar it repeats stays last, where the venue put it.
  entries.sort((one, other) => one.bar.time - other.bar.time)
  if (endsWithQuoteRow(entries)) entries.pop()
  return entries.map((entry) => entry.bar)
}

/**
 * Folds bars into buckets (first open, last close, high and low across, volume summed).
 * Buckets start on clock boundaries, so two reads agree on where a bar starts.
 *
 * @param {object[]} bars - from {@link normalizeBars}
 * @param {number|null} bucketMs - null leaves the series as it is
 */
export function foldBars(bars, bucketMs) {
  if (!bucketMs) return bars
  const folded = []
  let current = null
  for (const bar of bars) {
    const start = Math.floor(bar.time / bucketMs) * bucketMs
    if (!current || current.time !== start) {
      current = { ...bar, time: start }
      folded.push(current)
      continue
    }
    current.high = Math.max(current.high, bar.high)
    current.low = Math.min(current.low, bar.low)
    current.close = bar.close
    current.volume += bar.volume
  }
  return folded
}

/**
 * Reads one instrument's bars from the venue.
 *
 * @param {string} symbol - registry ticker, e.g. GC=F or ^NDX
 * @param {string} interval - the desk's requested interval
 * @param {typeof fetch} [fetcher]
 * @returns {Promise<object[]|null>} folded bars, or null when this request is
 *   not the venue's to serve
 */
export async function readFallbackSeries(symbol, interval, fetcher = fetch) {
  const plan = SERIES_PLAN[interval]
  const venueSymbol = FALLBACK_SYMBOLS[symbol]
  if (!plan || !venueSymbol) return null

  for (const timeRange of plan.ranges) {
    const key = `${venueSymbol}|${timeRange}`
    const held = cache.get(key)
    const bars =
      held && Date.now() - held.at < TTL_MS
        ? held.bars
        : await fetchBars(venueSymbol, timeRange, key, fetcher)
    if (!bars?.length) continue
    const folded = foldBars(bars, plan.bucketMs)
    // One bar is a price, not a series, and the surfaces read it as structure.
    if (folded.length >= 2) return folded
  }
  return null
}

async function fetchBars(venueSymbol, timeRange, key, fetcher) {
  const query = new URLSearchParams({
    operationName: 'getQuoteChartData',
    variables: JSON.stringify({ symbol: venueSymbol, timeRange }),
    query: CHART_QUERY,
  })
  try {
    const response = await fetcher(`${CHART_URL}?${query}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    })
    if (!response.ok) return null
    const body = await response.json()
    const bars = normalizeBars(body?.data?.chartData?.priceBars)
    if (!bars.length) return null
    remember(key, bars)
    return bars
  } catch {
    return null
  }
}

const DAY_MS = 24 * 60 * MINUTE_MS

/** Which New York day an instant falls on, counted from the epoch. */
function newYorkDay(utcMs) {
  return Math.floor((utcMs + offsetAt(utcMs)) / DAY_MS)
}

// The day's high and low, from the bars on the last bar's New York day. Without it the client
// would measure across the whole multi-day window and show a range several times too wide.
function sessionRange(bars) {
  const last = bars[bars.length - 1]
  const day = newYorkDay(last.time)
  let high = last.high
  let low = last.low
  for (let index = bars.length - 2; index >= 0; index -= 1) {
    if (newYorkDay(bars[index].time) !== day) break
    high = Math.max(high, bars[index].high)
    low = Math.min(low, bars[index].low)
  }
  return { high, low }
}

/**
 * The previous New York day's last close, so the "day's change" is not a 5-minute change.
 * Null when the payload holds only one day; the screens show that as unavailable.
 *
 * @param {object[]} bars - oldest first
 * @returns {number|null}
 */
function previousSessionClose(bars) {
  const day = newYorkDay(bars[bars.length - 1].time)
  for (let index = bars.length - 2; index >= 0; index -= 1) {
    if (newYorkDay(bars[index].time) !== day) return bars[index].close
  }
  return null
}

/**
 * Puts a bar series into the chart shape, labelled the same way as the main feed.
 *
 * @param {object[]} bars - from {@link readFallbackSeries}
 * @param {string} symbol - the registry ticker the request asked for
 * @returns {object} the chart-shaped payload
 */
export function toSeriesPayload(bars, symbol) {
  const venue = VENUE_NAMES[FALLBACK_SYMBOLS[symbol]] ?? null
  const last = bars[bars.length - 1]
  const previousClose = previousSessionClose(bars)
  const session = sessionRange(bars)
  return {
    chart: {
      result: [
        {
          meta: {
            symbol,
            currency: 'USD',
            exchangeName: venue,
            fullExchangeName: venue,
            regularMarketPrice: last.close,
            ...(previousClose == null ? {} : { chartPreviousClose: previousClose }),
            regularMarketDayHigh: session.high,
            regularMarketDayLow: session.low,
            regularMarketTime: Math.floor(last.time / 1000),
          },
          timestamp: bars.map((bar) => Math.floor(bar.time / 1000)),
          indicators: {
            quote: [
              {
                open: bars.map((bar) => bar.open),
                high: bars.map((bar) => bar.high),
                low: bars.map((bar) => bar.low),
                close: bars.map((bar) => bar.close),
                volume: bars.map((bar) => bar.volume),
              },
            ],
          },
        },
      ],
      error: null,
    },
  }
}

/** Drops the cache so the next read goes upstream. */
export function clearSeriesCache() {
  cache.clear()
}
