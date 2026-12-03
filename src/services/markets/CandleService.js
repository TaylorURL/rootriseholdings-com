import { fetchSeries } from './ChartFeedService.js'

// Candle history for the structure engine, cached per instrument and timeframe for about one
// bar's length, since a second read inside a bar returns the same data.

/** How long a cached series stays current, by timeframe. */
const CACHE_TTL = {
  '15m': 3 * 60 * 1000,
  '1H': 10 * 60 * 1000,
  '4H': 30 * 60 * 1000,
  Daily: 60 * 60 * 1000,
}

const cache = new Map()

function cacheKey(providerSymbol, timeframe) {
  return `${providerSymbol}|${timeframe}`
}

/**
 * Only real series are cached. A failure is returned but not stored, so the next read tries again.
 *
 * @param {object} args
 * @param {string} args.providerSymbol - the feed's ticker for this instrument
 * @param {'15m'|'1H'|'4H'|'Daily'} args.timeframe
 * @param {AbortSignal} [args.signal]
 * @returns {Promise<{ok:true, candles:object[], providerSymbol:string, exchange:string|null}
 *   |{ok:false, reason:string, detail:string|null}>}
 */
export async function fetchCandles({ providerSymbol, timeframe, signal }) {
  const key = cacheKey(providerSymbol, timeframe)
  const hit = cache.get(key)
  const ttl = CACHE_TTL[timeframe] ?? CACHE_TTL['1H']
  if (hit && Date.now() - hit.at < ttl) return hit.value

  const series = await fetchSeries(providerSymbol, timeframe, signal)
  if (!series.ok) return series
  cache.set(key, { at: Date.now(), value: series })
  return series
}

// Clears the cache. The server sweep calls this, since a warm function would otherwise reuse
// the last pass's bars.
export function clearCandleCache() {
  cache.clear()
}
