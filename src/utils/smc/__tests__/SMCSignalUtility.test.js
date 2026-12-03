import test from 'node:test'
import assert from 'node:assert/strict'
import { deriveTradeCall } from '../SMCSignalUtility.js'
import { alignmentOf, scoreStructure } from '../SMCScoreUtility.js'
import {
  createSignal,
  resolveSignal,
  signalFingerprint,
  signalStats,
} from '../../../models/signals/Signal.js'
import {
  WITHHELD_REASONS,
  readInstrument,
  scoreAgainstRead,
  sweep,
} from '../../signals/SignalEngineUtility.js'
import { clearCandleCache } from '../../../services/markets/CandleService.js'

// A read that passes every gate, with numbers easy to check by hand: a 20-point move from 100
// to 120, a close at 105 and an ATR of 2, so the stop is 99.4 and it pays 15 against 5.6.
function read(overrides = {}) {
  return {
    trend: 'up',
    bias: 'Bullish',
    bosInTrend: 1,
    atr: 2,
    lastClose: 105,
    lastEvent: { type: 'BOS Up', level: 110, index: 20, strength: 'Strong' },
    lastStrength: 'Strong',
    displayState: 'BOS Up',
    barsSinceEvent: 3,
    retestState: 'Retested',
    pullbackState: 'Healthy',
    pullbackPct: 50,
    swings: { lastHigh: 120, lastLow: 100 },
    leg: { origin: 100, extreme: 120 },
    retracementPct: 70,
    inOte: true,
    legInvalidated: false,
    oteZone: { from: 104.2, to: 107.6 },
    dealingRange: { high: 120, low: 100, positionPct: 25 },
    premiumDiscount: 'Discount',
    ...overrides,
  }
}

/** The mirror of read(), for the short side. */
function shortRead(overrides = {}) {
  return read({
    trend: 'down',
    bias: 'Bearish',
    lastClose: 115,
    lastEvent: { type: 'BOS Down', level: 110, index: 20, strength: 'Strong' },
    displayState: 'BOS Down',
    swings: { lastHigh: 120, lastLow: 100 },
    leg: { origin: 120, extreme: 100 },
    dealingRange: { high: 120, low: 100, positionPct: 75 },
    premiumDiscount: 'Premium',
    ...overrides,
  })
}

const long = (overrides, args = {}) =>
  deriveTradeCall({ execution: read(overrides), alignment: 'Full Bull', ...args })

const short = (overrides, args = {}) =>
  deriveTradeCall({ execution: shortRead(overrides), alignment: 'Full Bear', ...args })

test('a long enters at the close with the stop an ATR past the swing', () => {
  const { call } = long()
  assert.equal(call.side, 'BUY')
  assert.equal(call.entry, 105)
  assert.ok(Math.abs(call.stop - 97.6) < 1e-9, 'stop is the swing low less 1.2 ATR')
  assert.ok(Math.abs(call.target - (100 + 20 * 1.618)) < 1e-9, 'target is the 1.618 extension')
  assert.ok(Math.abs(call.rewardToRisk - 27.36 / 7.4) < 1e-9)
})

test('a long carries the two runner targets beyond its own', () => {
  const { call } = long()
  assert.equal(call.target2, 140)
  assert.ok(Math.abs(call.target3 - (100 + 20 * 2.618)) < 1e-9)
  assert.ok(call.target2 > call.target && call.target3 > call.target2)
})

test('a short mirrors the long, with the stop above the swing high', () => {
  const { call } = short()
  assert.equal(call.side, 'SELL')
  assert.equal(call.entry, 115)
  assert.ok(Math.abs(call.stop - 122.4) < 1e-9)
  assert.ok(Math.abs(call.target - (120 - 20 * 1.618)) < 1e-9)
})

test('a setup under the minimum reward-to-risk is refused, not published', () => {
  // A close at 115 leaves 5 to the target against 15.6 of risk.
  const { call, standDown } = long({ lastClose: 115 })
  assert.equal(call, null)
  assert.match(standDown, /minimum/i)
})

test('a weak or reclaimed break is refused', () => {
  assert.equal(long({ lastStrength: 'Weak' }).call, null)
  assert.equal(long({ lastStrength: 'Failed' }).call, null)
  assert.match(long({ lastStrength: 'Failed' }).standDown, /reclaimed/i)
})

test('a pullback outside the tradeable depths is refused', () => {
  assert.equal(long({ pullbackState: 'Deep' }).call, null)
  assert.equal(long({ pullbackState: 'Invalidated' }).call, null)
  assert.equal(long({ pullbackState: 'None' }).call, null)
  // A shallow pullback gives no discount, so the stop sits a whole leg away.
  assert.equal(long({ pullbackState: 'Shallow', pullbackPct: 20 }).call, null)
  assert.ok(long({ pullbackState: 'Healthy' }).call)
})

test('a break that was never retested is refused', () => {
  assert.equal(long({ retestState: 'No Return' }).call, null)
  assert.equal(long({ retestState: 'Pending' }).call, null)
  assert.match(long({ retestState: 'Pending' }).standDown, /waits for one that held/i)
  assert.ok(long({ retestState: 'Retested' }).call)
})

test('a failed retest is refused', () => {
  const { call, standDown } = long({ retestState: 'Failed Retest' })
  assert.equal(call, null)
  assert.match(standDown, /retest/i)
})

test('higher timeframes that oppose the side refuse the call', () => {
  assert.equal(deriveTradeCall({ execution: read(), alignment: 'Full Bear' }).call, null)
  assert.match(
    deriveTradeCall({ execution: read(), alignment: 'Partial Bear' }).standDown,
    /against this side/i
  )
  assert.ok(deriveTradeCall({ execution: read(), alignment: 'Partial Bull' }).call)
})

test('higher timeframes that merely disagree with each other do not refuse the call', () => {
  // "Mixed" means the three timeframes have no two-thirds majority. The score already
  // counts it, so a read scoring 100 against 5 must still publish.
  const { call, scores, standDown } = deriveTradeCall({ execution: read(), alignment: 'Mixed' })
  assert.ok(call, standDown ?? 'a mixed read is not an opposed one')
  assert.equal(scores.continuation, 100)
  assert.equal(scores.reversalRisk, 5)
  assert.equal(call.side, 'BUY')
})

test('a mixed read still has to clear the floor on its own merits', () => {
  // The same alignment on a read below the score floor is still refused, for the score.
  const { call, standDown } = deriveTradeCall({
    execution: read({
      bias: 'Neutral',
      displayState: 'Range',
      lastStrength: 'Moderate',
      pullbackState: 'Shallow',
      retestState: 'Pending',
      premiumDiscount: 'Premium',
    }),
    alignment: 'Mixed',
  })
  assert.equal(call, null)
  assert.match(standDown, /continuation/i)
})

test('a continuation score under the floor refuses the call', () => {
  // Each part passes on its own, but together they score too low.
  const { call, standDown } = deriveTradeCall({
    execution: read({
      bias: 'Neutral',
      displayState: 'Range',
      lastStrength: 'Moderate',
      pullbackState: 'Shallow',
      retestState: 'Pending',
      premiumDiscount: 'Premium',
    }),
    alignment: 'Partial Bull',
  })
  assert.equal(call, null)
  assert.match(standDown, /continuation/i)
})

test('reversal risk exactly at the ceiling is still allowed', () => {
  const { call, scores } = long({ displayState: 'Range', premiumDiscount: 'Premium' })
  assert.equal(scores.reversalRisk, 30)
  assert.ok(call, 'the ceiling is inclusive, as the indicator has it')
})

test('the scores are reported whether or not a call comes out of them', () => {
  const refused = long({ lastStrength: 'Failed' })
  assert.equal(refused.call, null)
  assert.ok(refused.scores.reversalRisk >= 25, 'a failed break carries its risk into the report')
})

test('no trend stands down', () => {
  assert.equal(long({ trend: 'none' }).call, null)
})

test('a shorts-only instrument stands down rather than calling a long', () => {
  const { call, standDown } = long({}, { sideConstraint: 'SHORT' })
  assert.equal(call, null)
  assert.match(standDown, /shorts only/i)
})

test('a shorts-only instrument still calls the short', () => {
  assert.equal(short({}, { sideConstraint: 'SHORT' }).call.side, 'SELL')
})

test('the grade needs both the score and the reward', () => {
  // Continuation 100 paying 3.70 is A+; entering 30 points later pays 2.70, which is an A.
  assert.equal(long().call.grade, 'A+')
  assert.equal(long({ lastClose: 107 }).call.grade, 'A')
})

test('alignment is a three-way vote', () => {
  assert.equal(alignmentOf(['Bullish', 'Bullish', 'Bullish']), 'Full Bull')
  assert.equal(alignmentOf(['Bearish', 'Bearish', 'Bearish']), 'Full Bear')
  assert.equal(alignmentOf(['Bullish', 'Bullish', 'Neutral']), 'Partial Bull')
  assert.equal(alignmentOf(['Bullish', 'Bullish', 'Bearish']), 'Mixed')
  assert.equal(alignmentOf(['Bullish', 'Neutral', 'Bearish']), 'Mixed')
})

test('the scores are capped at 100', () => {
  const scores = scoreStructure(read(), 'Full Bull')
  assert.equal(scores.continuation, 100)
  assert.ok(scores.reversalRisk <= 100)
})

/** A signal published at t=0 on a 1H timeframe. */
function signal(overrides = {}) {
  const { call } = deriveTradeCall({ execution: read(), alignment: 'Full Bull' })
  return {
    ...createSignal({ symbol: 'XAUUSD', timeframe: '1H', call, price: 118, now: 0 }),
    ...overrides,
  }
}

const bar = (time, low, high) => ({ time, low, high, open: low, close: high })

test('a signal stays live until price reaches the entry', () => {
  const resolved = resolveSignal(signal(), [bar(1000, 115, 119)], 2000)
  assert.equal(resolved.status, 'live')
  assert.equal(resolved.filledAt, null)
})

test('a filled signal that reaches the target scores its planned R', () => {
  const published = signal()
  const resolved = resolveSignal(published, [bar(1000, 104, 108), bar(2000, 130, 133)], 3000)
  assert.equal(resolved.status, 'target')
  assert.equal(resolved.filledAt, 1000)
  assert.equal(resolved.realisedR, published.rewardToRisk)
})

test('a filled signal that reaches the stop scores exactly -1R', () => {
  const resolved = resolveSignal(signal(), [bar(1000, 104, 108), bar(2000, 96, 101)], 3000)
  assert.equal(resolved.status, 'stop')
  assert.equal(resolved.realisedR, -1)
})

test('a bar spanning both sides is read as the stop', () => {
  const resolved = resolveSignal(signal(), [bar(1000, 95, 125)], 3000)
  assert.equal(resolved.status, 'stop')
})

// The fill bar may have hit the target before the entry, so it cannot pay the call out.
// The call is filled and still standing.
test('the bar that fills a call cannot also pay it out', () => {
  const filled = resolveSignal(signal(), [bar(1000, 100, 121)], 3000)
  assert.equal(filled.status, 'filled')
  assert.equal(filled.filledAt, 1000)
  assert.equal(filled.realisedR, null)
})

test('the bar after the fill can pay it out', () => {
  const published = signal()
  const resolved = resolveSignal(published, [bar(1000, 100, 121), bar(2000, 130, 133)], 3000)
  assert.equal(resolved.status, 'target')
  assert.equal(resolved.filledAt, 1000)
  assert.equal(resolved.realisedR, published.rewardToRisk)
})

test('the bar that fills a call can still stop it out', () => {
  const resolved = resolveSignal(signal(), [bar(1000, 95, 121)], 3000)
  assert.equal(resolved.status, 'stop')
  assert.equal(resolved.realisedR, -1)
})

test('a signal price never reached expires rather than counting as a loss', () => {
  const resolved = resolveSignal(signal(), [bar(1000, 115, 119)], 49 * 3_600_000)
  assert.equal(resolved.status, 'expired')
  assert.equal(resolved.realisedR, null)
})

test('a settled signal is never re-scored', () => {
  const settled = { ...signal(), status: 'stop', realisedR: -1 }
  assert.deepEqual(resolveSignal(settled, [bar(1000, 118, 121)], 3000), settled)
})

test('the same call twice carries one fingerprint', () => {
  const { call } = deriveTradeCall({ execution: read() })
  const first = signalFingerprint({ symbol: 'XAUUSD', timeframe: '1H', ...call })
  const second = signalFingerprint({ symbol: 'XAUUSD', timeframe: '1H', ...call })
  assert.equal(first, second)
  assert.notEqual(first, signalFingerprint({ symbol: 'XAUUSD', timeframe: '15m', ...call }))
})

test('the hit rate counts only the calls that became trades', () => {
  const stats = signalStats([
    { status: 'target', realisedR: 2, emittedAt: 1 },
    { status: 'stop', realisedR: -1, emittedAt: 2 },
    { status: 'expired', realisedR: null, emittedAt: 3 },
    { status: 'live', realisedR: null, emittedAt: 4 },
  ])
  assert.equal(stats.published, 4)
  assert.equal(stats.triggered, 2)
  assert.equal(stats.hitRate, 0.5)
  assert.equal(stats.expired, 1)
  assert.equal(stats.live, 1)
  assert.equal(stats.totalR, 1)
})

// Gold's venues differ by tens of dollars, and a scale error hits targets before stops,
// so a call is not scored against a venue it was not made on.
test('a call is not scored against a venue it was not minted on', () => {
  const { call } = deriveTradeCall({ execution: read(), alignment: 'Full Bull' })
  const minted = createSignal({
    symbol: 'XAUUSD',
    timeframe: '1H',
    call,
    price: 118,
    venue: 'OANDA',
    now: 0,
  })
  assert.equal(minted.venue, 'OANDA')

  const candles = [bar(1000, 104, 108), bar(2000, 130, 133)]
  const ownVenue = scoreAgainstRead(minted, { ok: true, candles, exchange: 'OANDA' }, 3000)
  assert.equal(ownVenue.status, 'target')

  const elsewhere = scoreAgainstRead(
    minted,
    { ok: true, candles, exchange: 'Spot (COMEX basis)' },
    3000
  )
  assert.equal(elsewhere.status, 'live')
  assert.equal(elsewhere.realisedR, null)
})

test('a call minted without a venue is scored by whatever answered', () => {
  const { call } = deriveTradeCall({ execution: read(), alignment: 'Full Bull' })
  const minted = createSignal({ symbol: 'XAUUSD', timeframe: '1H', call, price: 118, now: 0 })
  assert.equal(minted.venue, null)
  const candles = [bar(1000, 104, 108), bar(2000, 130, 133)]
  assert.equal(
    scoreAgainstRead(minted, { ok: true, candles, exchange: 'Anything' }, 3000).status,
    'target'
  )
})

test('a call whose instrument went unread this pass is not scored', () => {
  const { call } = deriveTradeCall({ execution: read(), alignment: 'Full Bull' })
  const minted = createSignal({ symbol: 'XAUUSD', timeframe: '1H', call, price: 118, now: 0 })
  assert.deepEqual(scoreAgainstRead(minted, null, 3000), minted)
  assert.deepEqual(scoreAgainstRead(minted, { candles: null, exchange: 'OANDA' }, 3000), minted)
  assert.deepEqual(scoreAgainstRead(minted, { ok: false, symbol: 'XAUUSD' }, 3000), minted)
})

// A call expires on time even when its feed stops answering.
test('a call whose feed went quiet expires rather than standing forever', () => {
  const { call } = deriveTradeCall({ execution: read(), alignment: 'Full Bull' })
  const minted = createSignal({
    symbol: 'XAUUSD',
    timeframe: '1H',
    call,
    price: 118,
    venue: 'OANDA',
    now: 0,
  })

  const HOUR = 3_600_000
  const withinWindow = 47 * HOUR
  const pastWindow = 49 * HOUR

  assert.equal(scoreAgainstRead(minted, null, withinWindow).status, 'live')
  assert.equal(scoreAgainstRead(minted, null, pastWindow).status, 'expired')
  assert.equal(
    scoreAgainstRead(minted, { ok: false, symbol: 'XAUUSD' }, pastWindow).status,
    'expired'
  )
  // A different venue is still not scored against, but the deadline still applies.
  const elsewhere = scoreAgainstRead(
    minted,
    { ok: true, candles: [bar(1000, 104, 108)], exchange: 'Spot (COMEX basis)' },
    pastWindow
  )
  assert.equal(elsewhere.status, 'expired')
  assert.equal(elsewhere.realisedR, null)
})

// The fingerprint must not change while the live price and ATR move under one setup.
test('a setup keeps one fingerprint while its price moves under it', () => {
  const first = signalFingerprint({
    symbol: 'US30',
    timeframe: '15m',
    side: 'BUY',
    setup: 'BOS',
    entry: 44_210.5,
    stop: 44_100,
    target: 44_600,
  })
  const laterInTheSameSetup = signalFingerprint({
    symbol: 'US30',
    timeframe: '15m',
    side: 'BUY',
    setup: 'BOS',
    entry: 44_231.75,
    stop: 44_103.2,
    target: 44_600,
  })
  assert.equal(first, laterInTheSameSetup)
})

test('a setup on different structure is a different call', () => {
  const base = { symbol: 'US30', timeframe: '15m', side: 'BUY', setup: 'BOS', target: 44_600 }
  const fingerprint = signalFingerprint(base)
  assert.notEqual(fingerprint, signalFingerprint({ ...base, target: 44_700 }))
  assert.notEqual(fingerprint, signalFingerprint({ ...base, side: 'SELL' }))
  assert.notEqual(fingerprint, signalFingerprint({ ...base, setup: 'CHoCH' }))
  assert.notEqual(fingerprint, signalFingerprint({ ...base, timeframe: '1H' }))
  assert.notEqual(fingerprint, signalFingerprint({ ...base, symbol: 'NAS100' }))
})

// A pass that read nothing books nothing: the answer may have printed during the outage.
test('a pass that read nothing books nothing', async (t) => {
  const previous = globalThis.fetch
  globalThis.fetch = async () => {
    throw new Error('the feed is dark')
  }
  t.after(() => {
    globalThis.fetch = previous
  })

  const { call } = deriveTradeCall({ execution: read(), alignment: 'Full Bull' })
  const standing = createSignal({
    symbol: 'XAUUSD',
    timeframe: '1H',
    call,
    price: 118,
    venue: 'OANDA',
    now: 0,
  })

  const wellPastTheDeadline = 500 * 3_600_000
  const outcome = await sweep({ signals: [standing], now: wellPastTheDeadline })

  assert.equal(Object.keys(outcome.reads).length, 0)
  assert.ok(outcome.unread.length > 0)
  assert.equal(outcome.signals[0].status, 'live')
  assert.deepEqual(outcome.signals[0], standing)
})

// Thin reads (served from memory, or with no bias timeframes) look healthy but must not
// publish; standing calls are still scored against them.
const bars = (count = 60) =>
  Array.from({ length: count }, (_, at) => ({
    time: 1_700_000_000_000 + at * 3_600_000,
    open: 100 + at,
    high: 103 + at,
    low: 99 + at,
    close: 102 + at,
    volume: 1,
  }))

/**
 * A feed that answers per timeframe, matched on interval and range together (1H and 4H both
 * ask for hourly bars). The candle cache is cleared around each case so cases do not share answers.
 */
function feedReturning(t, answer) {
  const previous = globalThis.fetch
  clearCandleCache()
  globalThis.fetch = async (url) => {
    const query = new URL(url, 'https://desk.test')
    const shape = answer(query.searchParams.get('interval'), query.searchParams.get('range'))
    if (!shape) return { ok: false, status: 503, json: async () => ({}) }
    return { ok: true, status: 200, json: async () => shape }
  }
  t.after(() => {
    globalThis.fetch = previous
    clearCandleCache()
  })
}

/** The query each of the desk's timeframes goes out as. */
const EXECUTION = (interval, range) => interval === '1h' && range === '1mo'
const DAILY = (interval) => interval === '1d'

const chartOf = (candles, extra = {}) => ({
  chart: {
    result: [
      {
        meta: { symbol: 'GC=F', fullExchangeName: 'OANDA', regularMarketPrice: 120, ...extra },
        timestamp: candles.map((candle) => Math.round(candle.time / 1000)),
        indicators: {
          quote: [
            {
              open: candles.map((candle) => candle.open),
              high: candles.map((candle) => candle.high),
              low: candles.map((candle) => candle.low),
              close: candles.map((candle) => candle.close),
              volume: candles.map((candle) => candle.volume),
            },
          ],
        },
      },
    ],
    error: null,
  },
})

const GOLD = {
  symbol: 'XAUUSD',
  providerSymbol: 'GC=F',
  primaryTimeframe: '1H',
  biasTimeframes: ['Daily', '4H'],
  sideConstraint: null,
}

test('a series the feed answered from memory cannot mint a call', async (t) => {
  feedReturning(t, () => chartOf(bars(), { stale: true, staleSeconds: 2400 }))

  const result = await readInstrument(GOLD)
  assert.equal(result.ok, true, 'the read still answers, so standing calls can be scored')
  assert.equal(result.call, null, 'nothing is minted off a price that is not the tape')
  assert.ok(result.withheld.some((held) => held.reason === WITHHELD_REASONS.remembered))
  assert.ok(result.standDown, 'the reason is stated where a refused setup states one')
  // The structure read itself is kept: it is the honest reading of the bars that came back.
  assert.ok(result.execution)
  assert.ok(result.scores)
})

test('a read whose higher timeframes both failed cannot mint a call', async (t) => {
  feedReturning(t, (interval, range) => (EXECUTION(interval, range) ? chartOf(bars()) : null))

  const result = await readInstrument(GOLD)
  assert.equal(result.ok, true)
  assert.equal(result.call, null)
  assert.deepEqual(result.biasMissing, ['Daily', '4H'])
  assert.ok(result.withheld.some((held) => held.reason === WITHHELD_REASONS.unaligned))
})

test('one higher timeframe answering is a thinner vote, not an absent one', async (t) => {
  feedReturning(t, (interval, range) => (DAILY(interval, range) ? null : chartOf(bars())))

  const result = await readInstrument(GOLD)
  assert.deepEqual(result.biasMissing, ['Daily'])
  assert.deepEqual(result.withheld, [], 'two of three is still a majority the gate can read')
})

test('bars carrying no venue cannot mint a call that nothing could score later', async (t) => {
  feedReturning(t, () => chartOf(bars(), { fullExchangeName: undefined, exchangeName: undefined }))

  const result = await readInstrument(GOLD)
  assert.equal(result.call, null)
  assert.ok(result.withheld.some((held) => held.reason === WITHHELD_REASONS.unvenued))
})

test('a pass names the instruments that answered too thinly to call', async (t) => {
  // Every execution timeframe answers and no bias timeframe does, so nothing can publish.
  feedReturning(t, (interval, range) =>
    EXECUTION(interval, range) || interval === '15m' ? chartOf(bars()) : null
  )

  const outcome = await sweep({ signals: [], now: Date.now() })
  assert.ok(Object.keys(outcome.reads).length > 0, 'the execution timeframe answered')
  assert.equal(outcome.published.length, 0, 'nothing publishes off a one-way vote')
  assert.ok(outcome.withheld.length > 0, 'and the pass says so rather than reporting a clean read')
  assert.ok(outcome.withheld.every((held) => held.symbol && held.reason))
})
