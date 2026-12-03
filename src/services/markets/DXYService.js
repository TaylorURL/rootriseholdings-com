import { fetchQuote } from './ChartFeedService.js'

// The US Dollar Index as ICE publishes it, not rebuilt from its six currency pairs, because the
// published number is the one every other desk quotes.

/** ICE's own ticker for the index. */
export const DXY_SYMBOL = 'DX-Y.NYB'

/**
 * The current index level.
 *
 * @param {AbortSignal} [signal]
 * @returns {Promise<{value:number, changePct:number|null, previousClose:number|null,
 *   exchange:string|null, at:number|null}|null>} null when the feed is unreachable
 */
export async function fetchDxy(signal) {
  const quote = await fetchQuote(DXY_SYMBOL, signal)
  if (!quote) return null
  return {
    value: quote.price,
    changePct: quote.changePct,
    previousClose: quote.previousClose,
    exchange: quote.exchange,
    at: quote.marketTime,
  }
}
