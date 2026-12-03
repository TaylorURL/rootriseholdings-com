/**
 * A second, keyless source for prices when the chart feed refuses. One request covers every
 * instrument it carries. It has no candles (SeriesFallbackService reads those), so its answers
 * carry empty bar arrays. It quotes metals as spot, so no basis shift is needed.
 */

const QUOTE_URL = 'https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol'

/** Sent because the venue answers an empty body to a request without one. */
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36'

/** The FX pairs this venue carries, by the registry's own six-letter name. */
const FX_PAIRS = [
  'EURUSD',
  'GBPUSD',
  'AUDUSD',
  'NZDUSD',
  'USDJPY',
  'USDCAD',
  'USDCHF',
  'AUDCAD',
  'AUDCHF',
  'AUDJPY',
  'AUDNZD',
  'CADCHF',
  'CADJPY',
  'CHFJPY',
  'EURAUD',
  'EURCAD',
  'EURGBP',
  'EURJPY',
  'EURNZD',
  'GBPAUD',
  'GBPCAD',
  'GBPCHF',
  'GBPJPY',
  'GBPNZD',
  'NZDCAD',
  'NZDCHF',
  'NZDJPY',
]

/** The pairs the chart feed asks for under a name other than their six letters. */
const CHART_TICKERS = { USDJPY: 'JPY=X' }

// Dollar pairs are named by their other currency (JPY= is USD/JPY, EUR= is EUR/USD);
// crosses by both (EURJPY= is EUR/JPY).
function venueSymbolFor(pair) {
  const base = pair.slice(0, 3)
  const quote = pair.slice(3)
  if (base === 'USD') return `${quote}=`
  if (quote === 'USD') return `${base}=`
  return `${pair}=`
}

const FX_ENTRIES = FX_PAIRS.map((pair) => ({
  ticker: CHART_TICKERS[pair] ?? `${pair}=X`,
  venueSymbol: venueSymbolFor(pair),
  label: `${pair.slice(0, 3)}/${pair.slice(3)}`,
}))

// Registry ticker to this venue's name. Metals are spot here (futures in the chart feed),
// crude is the front month with an @ prefix, and crypto ends in .CM=.
export const FALLBACK_SYMBOLS = {
  'GC=F': 'XAU=',
  'SI=F': 'XAG=',
  'CL=F': '@CL.1',
  'BTC-USD': 'BTC.CM=',
  'XRP-USD': 'XRP.CM=',
  '^GSPC': '.SPX',
  '^NDX': '.NDX',
  '^DJI': '.DJI',
  'DX-Y.NYB': '.DXY',
  ...Object.fromEntries(FX_ENTRIES.map((entry) => [entry.ticker, entry.venueSymbol])),
}

/** What this venue calls each instrument it answers for. */
export const VENUE_NAMES = {
  'XAU=': 'Gold Spot',
  'XAG=': 'Silver Spot',
  '@CL.1': 'WTI Crude',
  'BTC.CM=': 'Bitcoin',
  'XRP.CM=': 'XRP',
  '.SPX': 'S&P 500',
  '.NDX': 'Nasdaq 100',
  '.DJI': 'Dow Jones',
  '.DXY': 'ICE Dollar Index',
  ...Object.fromEntries(FX_ENTRIES.map((entry) => [entry.venueSymbol, entry.label])),
}

/** One read serves the desk for this long before another is worth making. */
const TTL_MS = 30_000

let cached = null

// Strips the commas in the venue's prices. Zero means "no figure" here (silver's day range
// reads 0.00 for hours), so it becomes null.
function toPrice(text) {
  if (typeof text === 'number') return Number.isFinite(text) && text !== 0 ? text : null
  if (typeof text !== 'string') return null
  const value = Number(text.replace(/,/g, ''))
  return Number.isFinite(value) && value !== 0 ? value : null
}

/** Normalizes one of the venue's rows into the fields a quote needs. */
export function normalizeQuote(row) {
  const price = toPrice(row?.last)
  if (price == null) return null
  const previousClose = toPrice(row?.previous_day_closing)
  const at = row?.last_time ? Date.parse(row.last_time) : Number.NaN
  return {
    price,
    previousClose,
    high: toPrice(row?.high),
    low: toPrice(row?.low),
    at: Number.isFinite(at) ? at : null,
    venue: VENUE_NAMES[row?.symbol] ?? row?.symbol ?? null,
  }
}

/**
 * Reads every instrument this venue carries, in one request.
 *
 * @param {typeof fetch} [fetcher]
 * @returns {Promise<Record<string, object>>} registry ticker to normalized
 *   quote, empty when the venue is unreachable
 */
export async function readFallbackQuotes(fetcher = fetch) {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.quotes
  const symbols = Object.values(FALLBACK_SYMBOLS).join('|')
  const url = `${QUOTE_URL}?symbols=${encodeURIComponent(symbols)}&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json`
  try {
    const response = await fetcher(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    })
    if (!response.ok) return cached?.quotes ?? {}
    const body = await response.json()
    const rows = [].concat(body?.FormattedQuoteResult?.FormattedQuote ?? [])
    const byVenueSymbol = {}
    for (const row of rows) {
      const quote = normalizeQuote(row)
      if (quote) byVenueSymbol[row.symbol] = quote
    }
    const quotes = {}
    for (const [ticker, venueSymbol] of Object.entries(FALLBACK_SYMBOLS)) {
      if (byVenueSymbol[venueSymbol]) quotes[ticker] = byVenueSymbol[venueSymbol]
    }
    if (Object.keys(quotes).length === 0) return cached?.quotes ?? {}
    cached = { at: Date.now(), quotes }
    return quotes
  } catch {
    return cached?.quotes ?? {}
  }
}

/**
 * Puts a quote into the chart shape. The candle arrays stay empty, so a structure read sees
 * no series instead of treating one price as a chart.
 *
 * @param {object} quote - from {@link normalizeQuote}
 * @param {string} symbol - the venue's name for the instrument
 * @returns {object} the chart-shaped payload
 */
export function toQuotePayload(quote, symbol) {
  return {
    chart: {
      result: [
        {
          meta: {
            symbol,
            currency: 'USD',
            exchangeName: quote.venue,
            fullExchangeName: quote.venue,
            regularMarketPrice: quote.price,
            chartPreviousClose: quote.previousClose,
            regularMarketDayHigh: quote.high,
            regularMarketDayLow: quote.low,
            regularMarketTime: quote.at == null ? null : Math.floor(quote.at / 1000),
            quoteOnly: true,
          },
          timestamp: [],
          indicators: { quote: [{ open: [], high: [], low: [], close: [], volume: [] }] },
        },
      ],
      error: null,
    },
  }
}

/** Drops the cache so the next read goes upstream. */
export function clearFallbackCache() {
  cached = null
}
