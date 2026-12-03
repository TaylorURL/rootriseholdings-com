import { startTransition, useEffect, useState } from 'react'
import { INSTRUMENTS } from '../../constants/instruments/InstrumentConstants.js'

/**
 * Live quotes for the desk's instruments. One shared poll serves every subscriber, so the
 * request count depends on the instruments, not the number of charts on screen. A missing
 * price is `null`, never a stand-in number.
 *
 * @typedef {object} Quote
 * @property {string} symbol - the desk's own instrument symbol
 * @property {number} price
 * @property {number|null} previousClose - the prior session's close
 * @property {number|null} change - move against that close in the instrument's own units
 * @property {number} changePct - the same move as a percentage, 0 where the feed sends none
 * @property {number|null} high - the session's high
 * @property {number|null} low - the session's low
 * @property {string|null} exchange - the venue the feed named
 * @property {number|null} marketTime - when the feed last printed, epoch ms
 * @property {string} providerSymbol - the ticker the price came from
 * @property {object[]} intraday - 5-minute bars for the current session
 */

// The edge caches a quote for a minute, so polling faster just re-reads the same copy.
const POLL_MS = 60_000

const listeners = new Set()

/** @type {{quotes: Quote[], bySymbol: Record<string, Quote>, loading: boolean, at: number|null}} */
let snapshot = { quotes: [], bySymbol: {}, loading: true, at: null }

let timer = null
let inFlight = null

function publish(next) {
  snapshot = next
  startTransition(() => listeners.forEach((listener) => listener(snapshot)))
}

/** One instrument's registry fields with its live quote folded in. */
async function readQuote(fetchQuote, meta) {
  const quote = await fetchQuote(meta.providerSymbol)
  if (!quote) return null
  return {
    symbol: meta.symbol,
    displaySymbol: meta.displaySymbol,
    name: meta.name,
    category: meta.category,
    moveLabel: meta.moveLabel,
    primaryTimeframe: meta.primaryTimeframe,
    sideConstraint: meta.sideConstraint,
    isPrimary: meta.isPrimary,
    isWatchOnly: meta.isWatchOnly,
    ...quote,
    changePct: quote.changePct ?? 0,
  }
}

/**
 * Reads every instrument at once and publishes one snapshot, so the screen never shows half
 * a refresh. All requests go out together: the edge cache, not the burst size, limits upstream use.
 */
async function poll() {
  if (inFlight) return inFlight
  inFlight = (async () => {
    // Loaded on the first read, so a page that never opens the stream never downloads it.
    const { fetchQuote } = await import('../../services/markets/ChartFeedService.js')
    const settled = await Promise.all(INSTRUMENTS.map((meta) => readQuote(fetchQuote, meta)))
    const quotes = settled.filter(Boolean)
    publish({
      quotes,
      bySymbol: Object.fromEntries(quotes.map((quote) => [quote.symbol, quote])),
      loading: false,
      at: Date.now(),
    })
  })()
  try {
    await inFlight
  } finally {
    inFlight = null
  }
  return undefined
}

function start() {
  if (timer) return
  poll()
  timer = setInterval(poll, POLL_MS)
}

function stop() {
  if (!timer) return
  clearInterval(timer)
  timer = null
}

/**
 * Subscribes to the shared quote stream. The poll runs while at least one component listens.
 * `enabled: false` holds it off; prerendered marketing pages use that to keep 30-odd requests
 * out of hydration.
 *
 * @param {object} [options]
 * @param {boolean} [options.enabled=true] - whether to open the stream yet
 * @returns {{quotes: Quote[], bySymbol: Record<string, Quote>, loading: boolean, at: number|null}}
 */
export function useInstrumentQuotes({ enabled = true } = {}) {
  const [state, setState] = useState(snapshot)

  useEffect(() => {
    if (!enabled) return undefined
    listeners.add(setState)
    start()
    setState(snapshot)
    return () => {
      listeners.delete(setState)
      if (!listeners.size) stop()
    }
  }, [enabled])

  return state
}

/**
 * One instrument off the shared stream.
 *
 * @param {string} symbol - the desk's instrument symbol, e.g. XAUUSD
 * @param {object} [options] - as {@link useInstrumentQuotes}
 * @returns {Quote|null} null while the first read is in flight, or when the
 *   feed does not serve this instrument
 */
export function useInstrumentQuote(symbol, options) {
  const { bySymbol } = useInstrumentQuotes(options)
  return bySymbol[symbol] ?? null
}
