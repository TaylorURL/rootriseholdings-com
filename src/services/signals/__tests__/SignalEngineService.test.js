import test from 'node:test'
import assert from 'node:assert/strict'
import { createSignal } from '../../../models/signals/Signal.js'
import { clearCandleCache } from '../../markets/CandleService.js'
import { deriveTradeCall } from '../../../utils/smc/SMCSignalUtility.js'
import { bar, read } from '../../../utils/smc/__tests__/TradeSetup.js'
import {
  WITHHELD_REASONS,
  readInstrument,
  scoreAgainstRead,
  sweep,
} from '../SignalEngineService.js'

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
