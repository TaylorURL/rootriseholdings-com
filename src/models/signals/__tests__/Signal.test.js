import test from 'node:test'
import assert from 'node:assert/strict'
import { deriveTradeCall } from '../../../utils/smc/SMCSignalUtility.js'
import { bar, read } from '../../../utils/smc/__tests__/TradeSetup.js'
import { createSignal, resolveSignal, signalFingerprint, signalStats } from '../Signal.js'

/** A signal published at t=0 on a 1H timeframe. */
function signal(overrides = {}) {
  const { call } = deriveTradeCall({ execution: read(), alignment: 'Full Bull' })
  return {
    ...createSignal({ symbol: 'XAUUSD', timeframe: '1H', call, price: 118, now: 0 }),
    ...overrides,
  }
}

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
