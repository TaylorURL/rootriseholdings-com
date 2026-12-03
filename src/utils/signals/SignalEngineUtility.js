import { SWEPT_INSTRUMENTS } from '../../constants/instruments/InstrumentConstants.js'
import { fetchCandles } from '../../services/markets/CandleService.js'
import { FEED_REASONS } from '../../services/markets/ChartFeedService.js'
import { analyzeStructure } from '../smc/SMCStructureUtility.js'
import { presetFor } from '../smc/SMCPresetUtility.js'
import { alignmentOf } from '../smc/SMCScoreUtility.js'
import { deriveTradeCall } from '../smc/SMCSignalUtility.js'
import {
  createSignal,
  resolveSignal,
  SETTLED,
  signalFingerprint,
} from '../../models/signals/Signal.js'

/**
 * One sweep: read each swept instrument's execution and bias timeframes, publish calls the
 * record does not already hold, and score standing calls against the same candles.
 * A call is published once per standing fingerprint. An unread instrument is reported with
 * its reason, and a thin read (served from memory, no bias timeframes, no venue) is scored
 * against but never publishes.
 */

/** Instruments a call is never published for, whatever structure says. */
const isPublishable = (meta) => meta.tradeable && !meta.isWatchOnly

// Why a read that answered still cannot publish a call. Standing calls are still scored against it.
export const WITHHELD_REASONS = {
  /** The feed answered this timeframe from its own memory, not from an upstream. */
  remembered: 'remembered',
  /** Neither higher timeframe answered, so alignment is the execution read alone. */
  unaligned: 'unaligned',
  /** The bars came back with no venue named, so no later read can be matched to them. */
  unvenued: 'unvenued',
}

/**
 * Reads one instrument: its structure, its call, and the candles the call is scored against.
 * No execution timeframe ends the read; a missing bias timeframe is named on the result.
 *
 * @param {object} meta - an instrument registry entry
 * @param {AbortSignal} [signal]
 * @returns {Promise<object>} a read, or `{ok:false, symbol, reason, detail}`
 */
export async function readInstrument(meta, signal) {
  const preset = presetFor(meta.symbol)
  const biasTimeframes = (meta.biasTimeframes ?? []).slice(0, 2)

  // Read both bias timeframes: alignment is a three-way vote.
  const [execution, ...biasReads] = await Promise.all([
    fetchCandles({
      providerSymbol: meta.providerSymbol,
      timeframe: meta.primaryTimeframe,
      signal,
    }),
    ...biasTimeframes.map((timeframe) =>
      fetchCandles({ providerSymbol: meta.providerSymbol, timeframe, signal })
    ),
  ])
  if (!execution.ok) {
    return {
      ok: false,
      symbol: meta.symbol,
      timeframe: meta.primaryTimeframe,
      reason: execution.reason,
      detail: execution.detail,
    }
  }

  const executionRead = analyzeStructure(execution.candles, { preset })
  const htfReads = biasReads.map((read) =>
    read.ok ? analyzeStructure(read.candles, { preset }) : null
  )
  const biasMissing = biasTimeframes.filter((_timeframe, index) => !biasReads[index].ok)
  const alignment = alignmentOf([executionRead.bias, ...htfReads.map((read) => read?.bias ?? null)])
  const price = execution.candles[execution.candles.length - 1]?.close ?? null

  const withheld = []
  if (execution.stale != null) {
    const age = Number.isFinite(execution.stale) ? `, ${execution.stale}s behind` : ''
    withheld.push({
      reason: WITHHELD_REASONS.remembered,
      detail: `${meta.primaryTimeframe} answered from memory${age}`,
    })
  }
  if (biasTimeframes.length > 0 && biasMissing.length === biasTimeframes.length) {
    withheld.push({
      reason: WITHHELD_REASONS.unaligned,
      detail: `neither ${biasTimeframes.join(' nor ')} answered`,
    })
  }
  // A call needs a venue, or it can later be scored against any price scale (on metals, a
  // $65 error that fakes wins).
  if (!execution.exchange) {
    withheld.push({ reason: WITHHELD_REASONS.unvenued, detail: 'the feed named no venue' })
  }

  // A thin read still shows its structure, but its call is withdrawn with the reason.
  const judged = deriveTradeCall({
    execution: executionRead,
    alignment,
    sideConstraint: meta.sideConstraint,
    price,
  })
  const judgement = withheld.length
    ? {
        ...judged,
        call: null,
        standDown: `The desk did not see enough to call this: ${withheld
          .map((held) => held.detail)
          .join(', ')}.`,
      }
    : judged

  return {
    ok: true,
    symbol: meta.symbol,
    timeframe: meta.primaryTimeframe,
    biasTimeframe: biasTimeframes[0] ?? null,
    biasTimeframes,
    biasMissing,
    withheld,
    stale: execution.stale ?? null,
    execution: executionRead,
    htf: htfReads[0] ?? null,
    htfReads,
    alignment,
    candles: execution.candles,
    exchange: execution.exchange,
    providerSymbol: execution.providerSymbol,
    price,
    ...judgement,
  }
}

/**
 * Scores a call against this pass's read, but only on the same venue it was read from:
 * gold's venues differ by up to $65, and a scale error hits targets before stops.
 * Off-venue or missing reads still apply the deadline. A missing venue counts as a match;
 * calls never carry one, since no-venue reads cannot publish.
 *
 * @param {object} signal
 * @param {object} [read] - this pass's read of the signal's instrument
 * @param {number} now - epoch ms
 * @returns {object} the signal, advanced or untouched
 */
export function scoreAgainstRead(signal, read, now) {
  const scoreable =
    read?.ok !== false &&
    Array.isArray(read?.candles) &&
    (!signal.venue || !read.exchange || signal.venue === read.exchange)
  // No candles: nothing is scored, but the deadline still applies.
  return resolveSignal(signal, scoreable ? read.candles : [], now)
}

/**
 * One full sweep.
 *
 * @param {object} args
 * @param {object[]} args.signals - the record as it stands
 * @param {AbortSignal} [args.abort]
 * @param {number} [args.now] - epoch ms
 * @returns {Promise<{signals:object[], published:object[], reads:Record<string,object>,
 *   unread:{symbol:string, reason:string, detail:string|null}[],
 *   withheld:{symbol:string, reason:string, detail:string|null}[], attempted:number}>}
 *   `withheld` is the instruments that answered but could not carry a call
 */
export async function sweep({ signals, abort, now = Date.now() }) {
  const instruments = SWEPT_INSTRUMENTS.filter(isPublishable)
  const results = await Promise.all(
    instruments.map((meta) =>
      // A throw counts as a failed read, not a missing instrument.
      readInstrument(meta, abort).catch((error) => ({
        ok: false,
        symbol: meta.symbol,
        timeframe: meta.primaryTimeframe,
        reason: FEED_REASONS.unreachable,
        detail: String(error?.message ?? error),
      }))
    )
  )

  const reads = {}
  const unread = []
  // Thin reads are scored, so they go in `reads`, and are also named here.
  const withheld = []
  for (const result of results) {
    if (result?.ok) {
      reads[result.symbol] = result
      for (const held of result.withheld ?? []) {
        withheld.push({ symbol: result.symbol, reason: held.reason, detail: held.detail ?? null })
      }
      continue
    }
    unread.push({
      symbol: result.symbol,
      reason: result.reason ?? FEED_REASONS.unreachable,
      detail: result.detail ?? null,
    })
  }

  const standing = new Set(
    signals.filter((entry) => !SETTLED.has(entry.status)).map((entry) => entry.fingerprint)
  )

  const published = []
  for (const result of results) {
    if (!result?.ok || !result.call) continue
    const fingerprint = signalFingerprint({
      symbol: result.symbol,
      timeframe: result.timeframe,
      ...result.call,
    })
    if (standing.has(fingerprint)) continue
    standing.add(fingerprint)
    published.push(
      createSignal({
        symbol: result.symbol,
        timeframe: result.timeframe,
        call: result.call,
        price: result.price,
        venue: result.exchange ?? null,
        now,
      })
    )
  }

  // A pass that read nothing expires nothing: the answer may have printed during the outage.
  const blind = Object.keys(reads).length === 0 && instruments.length > 0
  const scored = blind
    ? [...signals, ...published]
    : [...signals, ...published].map((entry) => scoreAgainstRead(entry, reads[entry.symbol], now))

  return { signals: scored, published, reads, unread, withheld, attempted: instruments.length }
}

/** The instruments a sweep covers, for a surface that lists them. */
export const PUBLISHED_INSTRUMENTS = SWEPT_INSTRUMENTS.filter(isPublishable)
