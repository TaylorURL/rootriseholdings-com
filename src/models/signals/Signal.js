/**
 * A published call, and how it is scored. A call keeps the four numbers it was published with
 * and is scored only against the bars printed after it.
 * Price must reach the entry first (a call that never fills is not a loss); then whichever of
 * stop or target is touched first wins. If one bar touches both, the stop counts, and the
 * target never counts on the bar that filled the call: ties go against the call.
 *
 * @typedef {object} Signal
 * @property {string} id
 * @property {string} symbol
 * @property {string} timeframe
 * @property {'BUY'|'SELL'} side
 * @property {number} entry
 * @property {number} stop
 * @property {number} target
 * @property {number} rewardToRisk
 * @property {string} grade
 * @property {string} setup
 * @property {string[]} reasons
 * @property {number} emittedAt - epoch ms
 * @property {string|null} venue - the feed the levels were minted against
 * @property {number|null} priceAtEmit
 * @property {'live'|'filled'|'target'|'stop'|'expired'} status
 * @property {number|null} filledAt
 * @property {number|null} resolvedAt
 * @property {number|null} realisedR - +rewardToRisk on a target, -1 on a stop
 */

/** How long a call stands before the tape is deemed to have ignored it. */
const EXPIRY_HOURS = { '15m': 8, '1H': 48, '4H': 120, Daily: 720 }

const HOUR_MS = 3_600_000

let counter = 0

function nextId(at) {
  counter += 1
  return `S${at.toString(36)}${counter.toString(36)}`
}

/**
 * What makes two calls the same call: symbol, timeframe, side, setup and target. The entry
 * and stop move on every pass; the target is fixed by the structure while a setup can be
 * published, so it changes only when the structure does.
 */
export function signalFingerprint({ symbol, timeframe, side, setup, target }) {
  const round = (value) => Number(value).toPrecision(8)
  return [symbol, timeframe, side, setup ?? '', round(target)].join('|')
}

/**
 * Creates a call. The venue is stored because gold's venues differ by up to $65, so a call is
 * only scored against the feed it was read from.
 *
 * @param {object} args
 * @param {string} args.symbol
 * @param {string} args.timeframe
 * @param {object} args.call - from {@link import('../../utils/smc/SMCSignalUtility.js').deriveTradeCall}
 * @param {number|null} [args.price] - the live price when the call was published
 * @param {string|null} [args.venue] - the feed the call was read off
 * @param {number} [args.now] - epoch ms
 * @returns {Signal}
 */
export function createSignal({
  symbol,
  timeframe,
  call,
  price = null,
  venue = null,
  now = Date.now(),
}) {
  return {
    id: nextId(now),
    fingerprint: signalFingerprint({ symbol, timeframe, ...call }),
    symbol,
    timeframe,
    side: call.side,
    entry: call.entry,
    stop: call.stop,
    target: call.target,
    target2: call.target2 ?? null,
    target3: call.target3 ?? null,
    rewardToRisk: call.rewardToRisk,
    grade: call.grade,
    setup: call.setup,
    continuation: call.continuation ?? null,
    reversalRisk: call.reversalRisk ?? null,
    alignment: call.alignment ?? null,
    reasons: [...(call.reasons ?? [])],
    emittedAt: now,
    venue,
    priceAtEmit: price,
    status: 'live',
    filledAt: null,
    resolvedAt: null,
    realisedR: null,
  }
}

function touched(candle, level) {
  return candle.low <= level && candle.high >= level
}

/**
 * Scores a signal against the bars printed since it was published.
 *
 * @param {Signal} signal
 * @param {object[]} candles - oldest first, any window covering the signal
 * @param {number} [now] - epoch ms
 * @returns {Signal} the signal, advanced as far as the candles allow
 */
export function resolveSignal(signal, candles, now = Date.now()) {
  if (signal.status === 'target' || signal.status === 'stop' || signal.status === 'expired') {
    return signal
  }

  const expiryMs = (EXPIRY_HOURS[signal.timeframe] ?? EXPIRY_HOURS['1H']) * HOUR_MS
  const deadline = signal.emittedAt + expiryMs
  let filledAt = signal.filledAt

  for (const candle of candles) {
    if (candle.time <= signal.emittedAt) continue
    let filledHere = false
    if (filledAt == null) {
      if (!touched(candle, signal.entry)) continue
      filledAt = candle.time
      filledHere = true
    }
    // A bar touching both sides counts as the stop: the order inside a bar is unknown.
    // For the same reason the fill bar cannot reach the target.
    const hitStop = touched(candle, signal.stop)
    const hitTarget = !filledHere && touched(candle, signal.target)
    if (hitStop) {
      return { ...signal, status: 'stop', filledAt, resolvedAt: candle.time, realisedR: -1 }
    }
    if (hitTarget) {
      return {
        ...signal,
        status: 'target',
        filledAt,
        resolvedAt: candle.time,
        realisedR: signal.rewardToRisk,
      }
    }
  }

  if (filledAt == null && now > deadline) {
    return { ...signal, status: 'expired', resolvedAt: deadline, realisedR: null }
  }
  return { ...signal, status: filledAt == null ? 'live' : 'filled', filledAt }
}

/** The statuses that mean the tape has finished answering. */
export const SETTLED = new Set(['target', 'stop', 'expired'])

/**
 * The record as a scoreboard. The hit rate counts only calls that filled; expiries are
 * counted separately.
 *
 * @param {Signal[]} signals
 * @returns {object} counts, hit rate and total R
 */
export function signalStats(signals) {
  const settled = signals.filter((signal) => SETTLED.has(signal.status))
  const traded = settled.filter((signal) => signal.status !== 'expired')
  const wins = traded.filter((signal) => signal.status === 'target')
  const totalR = traded.reduce((sum, signal) => sum + (signal.realisedR ?? 0), 0)
  return {
    published: signals.length,
    live: signals.filter((signal) => signal.status === 'live').length,
    open: signals.filter((signal) => signal.status === 'filled').length,
    triggered: traded.length,
    wins: wins.length,
    losses: traded.length - wins.length,
    expired: settled.filter((signal) => signal.status === 'expired').length,
    hitRate: traded.length ? wins.length / traded.length : null,
    totalR,
    averageR: traded.length ? totalR / traded.length : null,
  }
}
