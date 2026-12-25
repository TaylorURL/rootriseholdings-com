import test from 'node:test'
import assert from 'node:assert/strict'
import { describeForPush, notificationFor } from '../AnnounceService.js'
import { signal } from './AnnouncedSignal.js'

test('a call reads as an order ticket', () => {
  const line = describeForPush(signal())
  assert.equal(
    line,
    'BUY XAU/USD · A+ BOS · 1H | Entry 4650.12 | Stop 4640.40 | Target 4680.90 | R:R 3.10:1'
  )
})

test('prices print at the instrument’s own precision', () => {
  const line = describeForPush(
    signal({ symbol: 'GBPUSD', entry: 1.35091, stop: 1.34812, target: 1.35887 })
  )
  assert.match(line, /Entry 1\.35091/)
  assert.match(line, /Stop 1\.34812/)
  assert.equal(line.startsWith('BUY GBP/USD'), true)
})

// The alert is read on a lock screen, so it must hold everything needed to place the order.
// Both channels format the same call from the same numbers.
test('the notification carries the whole ticket at the instrument’s precision', () => {
  const notification = notificationFor(
    signal({
      symbol: 'GBPUSD',
      side: 'SELL',
      grade: 'A',
      entry: 1.35091,
      stop: 1.35412,
      target: 1.34295,
    }),
    { link: 'https://desk.test/app/signals' }
  )
  assert.equal(notification.subject, 'A SELL on GBP/USD')
  assert.deepEqual(notification.lines, [
    ['Instrument', 'GBP/USD'],
    ['Side', 'SELL'],
    ['Grade', 'A'],
    ['Setup', 'BOS'],
    ['Timeframe', '1H'],
    ['Entry', '1.35091'],
    ['Stop', '1.35412'],
    ['Target', '1.34295'],
    ['R:R', '3.10:1'],
  ])
  assert.equal(notification.body, 'Break of structure up on the 4H\nRetest held')
  assert.deepEqual(notification.link, { url: 'https://desk.test/app/signals' })
  assert.equal(notification.idempotency_key, 'signal:S1')
})

// Only an A+ grade sends the headers a phone treats as urgent; nothing published is `info`.
test('an A+ asks to break through and the rest do not', () => {
  assert.equal(notificationFor(signal({ grade: 'A+' })).severity, 'urgent')
  assert.equal(notificationFor(signal({ grade: 'A' })).severity, 'warning')
  assert.equal(notificationFor(signal({ grade: 'B' })).severity, 'warning')
})

// The retry key is the record's id. An id the endpoint rejects is a 4xx, which is never
// retried, so the alert would be lost.
test('the idempotency key is the record’s id in the shape the endpoint takes', () => {
  const key = notificationFor(
    signal({ id: '9f3c1d20-4a77-4a1e-9a8e-6d2b0c5f1e33' })
  ).idempotency_key
  assert.equal(key, 'signal:9f3c1d20-4a77-4a1e-9a8e-6d2b0c5f1e33')
  const messy = notificationFor(signal({ id: 'XAUUSD|1H|BUY' })).idempotency_key
  assert.match(messy, /^signal:[A-Za-z0-9:_.-]{1,200}$/)
})
