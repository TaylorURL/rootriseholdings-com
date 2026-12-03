/**
 * Spot gold and silver, and shifting a futures series onto spot. The public feed prices metals
 * off COMEX front months, which sit above spot by the cost of carry.
 * The shift (basis) is measured once per metal from a closed bar and held, so history is not
 * re-priced on every read; with no spot print, rebaseToSpot returns null instead of passing
 * futures off as spot.
 */

/** Keyless spot metal prints, no account behind them, one path per metal. */
const SPOT_URL = 'https://api.gold-api.com/price'

// The price moves within a minute; the basis it anchors moves over days.
const SPOT_TTL_MS = 60_000

/** The last print of each metal, held for the window above. */
const cached = new Map()

/**
 * @param {'XAU'|'XAG'} metal
 * @param {typeof fetch} [fetcher]
 * @returns {Promise<number|null>} spot USD per troy ounce, or null when the
 *   print is unreachable or unparseable
 */
export async function readSpotMetal(metal, fetcher = fetch) {
  const held = cached.get(metal)
  if (held && Date.now() - held.at < SPOT_TTL_MS) return held.price
  try {
    const response = await fetcher(`${SPOT_URL}/${metal}`, {
      headers: { Accept: 'application/json' },
    })
    if (!response.ok) return held?.price ?? null
    const body = await response.json()
    const price = Number(body?.price)
    if (!Number.isFinite(price) || price <= 0) return held?.price ?? null
    cached.set(metal, { at: Date.now(), price })
    return price
  } catch {
    return held?.price ?? null
  }
}

// Re-measured every 10 minutes to catch a front-month roll, while one desk sweep still uses
// a single figure for every timeframe.
const BASIS_TTL_MS = 600_000

// The two prices are never sampled at the same moment, so each new reading moves the held
// basis only a quarter of the way.
const BASIS_WEIGHT = 0.25

// A change bigger than this share of spot is a contract roll, taken at once instead of eased in.
const BASIS_JUMP = 0.005

/** The basis in force for each metal, and the print behind it. */
const bases = new Map()

/**
 * The basis to apply, measured again only once the held one has aged out.
 *
 * @param {string} key - the instrument whose carry is being read
 * @param {number} anchorClose - the futures leg, off a bar that has closed
 * @param {number} spot - the spot leg
 * @returns {{basis: number, anchor: number}} the shift and the print it was
 *   measured against
 */
function basisFor(key, anchorClose, spot) {
  const standing = bases.get(key)
  if (standing && Date.now() - standing.at < BASIS_TTL_MS) return standing
  const measured = anchorClose - spot
  const settled =
    standing && Math.abs(measured - standing.basis) < spot * BASIS_JUMP
      ? standing.basis + (measured - standing.basis) * BASIS_WEIGHT
      : measured
  const taken = { at: Date.now(), basis: settled, anchor: spot }
  bases.set(key, taken)
  return taken
}

// Bar width read from the timestamps (median of the last gaps, skipping session breaks).
function barSeconds(timestamps) {
  const gaps = []
  for (let index = Math.max(1, timestamps.length - 8); index < timestamps.length; index += 1) {
    const gap = timestamps[index] - timestamps[index - 1]
    if (Number.isFinite(gap) && gap > 0) gaps.push(gap)
  }
  if (gaps.length === 0) return null
  gaps.sort((one, other) => one - other)
  return gaps[Math.floor(gaps.length / 2)]
}

/**
 * The last bar that has closed. The final bar is still live until its width has passed,
 * so the basis is never measured from it.
 *
 * @param {object} result - a chart result
 * @returns {number} the index, or -1 when the series has no closed bar
 */
function closedThrough(result) {
  const timestamps = Array.isArray(result.timestamp) ? result.timestamp : []
  const width = barSeconds(timestamps)
  if (width == null) return -1
  const last = timestamps.length - 1
  return Date.now() >= (timestamps[last] + width) * 1000 ? last : last - 1
}

/** The prices in a chart payload's meta that name a level rather than a time. */
const META_PRICES = [
  'regularMarketPrice',
  'chartPreviousClose',
  'previousClose',
  'regularMarketDayHigh',
  'regularMarketDayLow',
]

function shift(value, basis) {
  return typeof value === 'number' && Number.isFinite(value) ? value - basis : value
}

/**
 * Rebases a futures chart payload onto spot.
 *
 * @param {object} payload - a chart-shaped response
 * @param {number|null} spot - the spot print the basis is measured against
 * @param {object} [naming] - the metal whose carry this is, and what the
 *   rebased series calls itself
 * @returns {object|null} the payload, shifted, or null when no honest anchor
 *   exists and the caller has to serve the metal from somewhere else
 */
export function rebaseToSpot(payload, spot, { metal, symbol, exchangeName } = {}) {
  const result = payload?.chart?.result?.[0]
  const quote = result?.indicators?.quote?.[0]
  if (!result || !quote || !Number.isFinite(spot) || spot <= 0) return null

  const closes = quote.close ?? []
  let anchorClose = null
  for (let index = Math.min(closedThrough(result), closes.length - 1); index >= 0; index -= 1) {
    const close = closes[index]
    if (typeof close === 'number' && Number.isFinite(close) && close > 0) {
      anchorClose = close
      break
    }
  }
  if (anchorClose == null) return null

  // Every interval of a metal shares one basis, keyed by the metal or the series' own symbol.
  const { basis, anchor } = basisFor(metal ?? result.meta?.symbol ?? '', anchorClose, spot)

  const rebasedQuote = { ...quote }
  for (const side of ['open', 'high', 'low', 'close']) {
    if (Array.isArray(quote[side])) {
      rebasedQuote[side] = quote[side].map((value) => shift(value, basis))
    }
  }

  const meta = { ...result.meta }
  for (const key of META_PRICES) {
    if (key in meta) meta[key] = shift(meta[key], basis)
  }
  if (symbol) meta.symbol = symbol
  if (exchangeName) {
    meta.exchangeName = exchangeName
    meta.fullExchangeName = exchangeName
  }
  // The shift actually applied and the spot price it was measured from.
  meta.spotBasis = basis
  meta.spotAnchor = anchor

  return {
    ...payload,
    chart: {
      ...payload.chart,
      result: [{ ...result, meta, indicators: { ...result.indicators, quote: [rebasedQuote] } }],
    },
  }
}

/** Drops both caches, so the next read prints and measures again. */
export function clearSpotCache() {
  cached.clear()
  bases.clear()
}
