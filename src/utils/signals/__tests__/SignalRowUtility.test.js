import test from 'node:test'
import assert from 'node:assert/strict'
import { fromRow, toRow } from '../SignalRowUtility.js'
import {
  loadPreferences,
  savePreferences,
} from '../../../services/signals/SignalPreferenceService.js'

/** A signal in the engine's own shape, with every optional field populated. */
function signal(overrides = {}) {
  return {
    id: 'S1abc',
    fingerprint: 'XAUUSD|1H|BUY|4650.0000|4640.0000|4680.0000',
    symbol: 'XAUUSD',
    timeframe: '1H',
    side: 'BUY',
    entry: 4650,
    stop: 4640,
    target: 4680,
    target2: 4700,
    target3: 4720,
    rewardToRisk: 3,
    grade: 'A+',
    setup: 'BOS',
    continuation: 92,
    reversalRisk: 18,
    alignment: 'Bullish',
    reasons: ['Structure broke up', 'Retest held'],
    emittedAt: 1_756_000_000_000,
    venue: 'OANDA',
    priceAtEmit: 4650,
    status: 'filled',
    filledAt: 1_756_000_600_000,
    resolvedAt: null,
    realisedR: null,
    ...overrides,
  }
}

// The server writes rows and the browser reads them, so both mappings must agree. A round trip
// checks that: what comes back matches what went in, plus the id and an empty announcement.
test('a signal survives the round trip through a row', () => {
  const original = signal()
  const row = { id: 'a6f1e2c4-0000-4000-8000-000000000001', ...toRow(original) }
  const returned = fromRow(row)
  assert.deepEqual(returned, { ...original, id: row.id, notifiedAt: null })
})

test('a row carries timestamps and the engine carries milliseconds', () => {
  const row = toRow(signal())
  assert.equal(row.emitted_at, new Date(1_756_000_000_000).toISOString())
  assert.equal(row.filled_at, new Date(1_756_000_600_000).toISOString())
  assert.equal(row.resolved_at, null)
})

test('the row leaves the id to the table', () => {
  assert.equal('id' in toRow(signal()), false)
})

// Saving a call and announcing it are separate, so an insert must not mark it as announced.
test('a call is written down without being marked as told', () => {
  assert.equal('notified_at' in toRow(signal()), false)
  assert.equal(fromRow({ ...toRow(signal()), notified_at: null }).notifiedAt, null)
  assert.equal(
    fromRow({ ...toRow(signal()), notified_at: '2026-09-04T14:02:00.000Z' }).notifiedAt,
    Date.parse('2026-09-04T14:02:00.000Z')
  )
})

test('an unresolved signal keeps its nulls rather than becoming zero', () => {
  const row = toRow(signal({ realisedR: null, target2: null, continuation: null }))
  assert.equal(row.realised_r, null)
  assert.equal(row.target2, null)
  assert.equal(row.continuation, null)
})

/** A stand-in for localStorage, so the preference test needs no browser. */
function memoryStorage(seed = {}) {
  const map = new Map(Object.entries(seed))
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, value),
  }
}

test('a preference written by this device is read back', () => {
  const storage = memoryStorage()
  savePreferences({ notifications: true }, storage)
  assert.deepEqual(loadPreferences(storage), { notifications: true })
})

// The old format kept the whole record here. An upgrade keeps the alert setting and drops the
// browser's stale copy of the signals.
test('a version 1 ledger contributes its preference and not its signals', () => {
  const storage = memoryStorage({
    'rr.signals.v1': JSON.stringify({
      version: 1,
      signals: [{ id: 'S1', status: 'target' }],
      preferences: { notifications: true },
    }),
  })
  const preferences = loadPreferences(storage)
  assert.deepEqual(preferences, { notifications: true })
  assert.equal('signals' in preferences, false)
})

test('an absent or unreadable store still yields a usable preference', () => {
  assert.deepEqual(loadPreferences(memoryStorage()), { notifications: false })
  assert.deepEqual(loadPreferences(memoryStorage({ 'rr.signals.v1': 'not json' })), {
    notifications: false,
  })
})
