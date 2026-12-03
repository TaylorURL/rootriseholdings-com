/**
 * The pure half of the OANDA feed: which instruments OANDA carries, how a chart query becomes
 * candle settings, and how candles become the chart shape. api/market holds the token and
 * does the fetching. OANDA is real time and prices metals as spot, unlike the public feed.
 */

// OANDA names for tickers that do not follow the six-letter rule below. The dollar index and
// crypto are missing because OANDA lists neither; they stay on the public feed.
const OANDA_INSTRUMENTS = {
  'GC=F': 'XAU_USD',
  'SI=F': 'XAG_USD',
  'CL=F': 'WTICO_USD',
  '^NDX': 'NAS100_USD',
  '^DJI': 'US30_USD',
  '^GSPC': 'SPX500_USD',
  'JPY=X': 'USD_JPY',
}

// EURJPY=X on the public feed is EUR_JPY on OANDA. Only this shape translates.
const FX_TICKER = /^([A-Z]{3})([A-Z]{3})=X$/

const GRANULARITY = { '5m': 'M5', '15m': 'M15', '1h': 'H1', '1d': 'D' }
const RANGE_DAYS = { '1d': 1, '5d': 5, '1mo': 31, '3mo': 93, '1y': 366 }
const BARS_PER_DAY = { M5: 288, M15: 96, H1: 24, D: 1 }

/** The most candles OANDA returns in one read. */
const MAX_CANDLE_COUNT = 5000

/** @returns {string|null} OANDA's instrument name, or null where it lists none */
export function oandaInstrumentFor(symbol) {
  if (OANDA_INSTRUMENTS[symbol]) return OANDA_INSTRUMENTS[symbol]
  const pair = FX_TICKER.exec(symbol ?? '')
  return pair ? `${pair[1]}_${pair[2]}` : null
}

/**
 * Turns a chart query into candle settings. The count is sized from calendar days, so it
 * overshoots (CFDs print no weekend bars) and the series is never short.
 *
 * @param {object} query
 * @param {string} query.interval - chart interval, e.g. 5m or 1h
 * @param {string} query.range - chart lookback, e.g. 1d or 3mo
 * @returns {{granularity:string, count:number}|null} null when either half has
 *   no OANDA translation
 */
export function oandaQuery({ interval, range }) {
  const granularity = GRANULARITY[interval]
  const days = RANGE_DAYS[range]
  if (!granularity || !days) return null
  return { granularity, count: Math.min(MAX_CANDLE_COUNT, days * BARS_PER_DAY[granularity]) }
}

/** OANDA sends prices as strings; a side that does not parse is no price. */
function toPrice(text) {
  if (text == null) return null
  const value = Number(text)
  return Number.isFinite(value) ? value : null
}

/**
 * Puts OANDA candles into the chart shape. Candles missing a price are dropped. The last daily
 * candle gives the day's range and the one before it the prior close, on OANDA's 5 p.m.
 * New York day, the same one prop platforms use.
 *
 * @param {object} args
 * @param {string} args.instrument - OANDA's instrument name, e.g. XAU_USD
 * @param {object[]} [args.candles] - the requested series
 * @param {object[]} [args.dailyCandles] - daily candles, most recent last
 * @returns {object} the chart-shaped payload
 */
export function toChartPayload({ instrument, candles = [], dailyCandles = [] }) {
  const stamps = []
  const open = []
  const high = []
  const low = []
  const close = []
  const volume = []
  for (const candle of candles) {
    const time = Math.floor(Number(candle?.time))
    const o = toPrice(candle?.mid?.o)
    const h = toPrice(candle?.mid?.h)
    const l = toPrice(candle?.mid?.l)
    const c = toPrice(candle?.mid?.c)
    if (!Number.isFinite(time) || o == null || h == null || l == null || c == null) continue
    stamps.push(time)
    open.push(o)
    high.push(h)
    low.push(l)
    close.push(c)
    volume.push(
      typeof candle.volume === 'number' && Number.isFinite(candle.volume) ? candle.volume : 0
    )
  }

  const today = dailyCandles.length > 0 ? dailyCandles[dailyCandles.length - 1] : null
  const prior = dailyCandles.length > 1 ? dailyCandles[dailyCandles.length - 2] : null
  const meta = {
    symbol: instrument,
    currency: 'USD',
    exchangeName: 'OANDA',
    fullExchangeName: 'OANDA',
    regularMarketPrice: close.length > 0 ? close[close.length - 1] : toPrice(today?.mid?.c),
    chartPreviousClose: toPrice(prior?.mid?.c),
    regularMarketDayHigh: toPrice(today?.mid?.h),
    regularMarketDayLow: toPrice(today?.mid?.l),
    regularMarketTime: stamps.length > 0 ? stamps[stamps.length - 1] : null,
  }

  return {
    chart: {
      result: [
        {
          meta,
          timestamp: stamps,
          indicators: { quote: [{ open, high, low, close, volume }] },
        },
      ],
      error: null,
    },
  }
}
