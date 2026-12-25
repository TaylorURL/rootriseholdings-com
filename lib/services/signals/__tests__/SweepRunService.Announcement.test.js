import test from 'node:test'
import assert from 'node:assert/strict'
import handler from '../../../../api/sweep.js'
import { SWEPT_INSTRUMENTS } from '../../../../src/constants/instruments/InstrumentConstants.js'
import { flatChart, host, recorder, request } from './SweepHost.js'

test('the feed being announced to being switched off is not a successful announcement', async (t) => {
  host(t, async (url) => {
    const symbol = decodeURIComponent(url.split('/data/market/')[1].split('?')[0])
    return new Response(JSON.stringify(flatChart(symbol)), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  })

  const response = recorder()
  await handler(request({ authorization: 'Bearer shibboleth' }), response)
  assert.equal(response.body.announced.configured, false)
})

/** A quiet market the engine can read without finding anything in it. */
const quietFeed = async (url) => {
  const symbol = decodeURIComponent(url.split('/data/market/')[1].split('?')[0])
  return new Response(JSON.stringify(flatChart(symbol)), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

/** A standing call as the table holds it, with nobody yet told about it. */
const unannounced = (overrides = {}) => ({
  id: '9f3c1d20-4a77-4a1e-9a8e-6d2b0c5f1e33',
  fingerprint: 'US30|15m|SELL|BOS|53053.244',
  symbol: 'US30',
  timeframe: '15m',
  side: 'SELL',
  entry: 53414,
  stop: 53561.62,
  target: 53053.244,
  reward_to_risk: 2.44,
  grade: 'B',
  setup: 'BOS',
  reasons: ['Break of structure down on the 1H'],
  emitted_at: new Date().toISOString(),
  venue: 'OANDA',
  status: 'live',
  notified_at: null,
  ...overrides,
})

// A pass announces what the record says nobody has been told about, so an alert lost to one bad
// minute goes out on the next pass.
test('a standing call nobody has been told about is announced and then marked', async (t) => {
  const { written, notified } = host(t, quietFeed, {
    queue: [unannounced()],
    notify: () =>
      new Response(JSON.stringify({ id: 'N1', delivered: 1, recipients: 1, duplicate: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
  })

  const response = recorder()
  await handler(request({ authorization: 'Bearer shibboleth' }), response)

  assert.equal(response.statusCode, 200)
  assert.equal(response.body.published, 0)
  assert.equal(notified.length, 1)
  assert.equal(notified[0].subject, 'B SELL on US30')
  assert.equal(notified[0].idempotency_key, 'signal:9f3c1d20-4a77-4a1e-9a8e-6d2b0c5f1e33')
  assert.equal(response.body.announced.email.sent, 1)
  assert.equal(response.body.announced.stamped, 'written')
  assert.ok(
    written.some((url) => url.includes('/signals') && url.includes('id=in.')),
    'the call is marked as told, so the next pass does not tell it again'
  )
})

// A pass that recorded a call but couldn't send the alert still answers 200, but is not ok, so its
// row shows the desk missed a call.
test('a notifications endpoint that is down leaves the pass not ok without failing the sweep', async (t) => {
  const { lines, notified } = host(t, quietFeed, {
    queue: [unannounced()],
    notify: () => new Response('{}', { status: 503 }),
  })

  const response = recorder()
  await handler(request({ authorization: 'Bearer shibboleth' }), response)

  assert.equal(response.statusCode, 200)
  assert.equal(response.body.ok, false)
  assert.match(response.body.error, /503/)
  assert.equal(response.body.read, SWEPT_INSTRUMENTS.length)
  // Tried twice, because no answer is not the same as a refusal.
  assert.equal(notified.length, 2)
  assert.equal(response.body.announced.email.sent, 0)
  assert.match(response.body.announced.error, /503/)
  // Nothing is marked, so the next pass offers the same call again.
  assert.equal(response.body.announced.stamped, 'skipped')
  assert.ok(
    lines.some((line) => line.startsWith('sweep ') && line.includes('503')),
    'a pass that could not get word out says so in the log'
  )
})

// Until the queue column exists, a pass announces what it just wrote.
test('a record with no queue yet falls back rather than announcing nothing', async (t) => {
  const previous = globalThis.fetch
  const { notified } = host(t, quietFeed, {
    notify: () =>
      new Response(JSON.stringify({ id: 'N1', delivered: 1 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
  })
  const withQueue = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.url
    if (url.includes('notified_at=is.null')) {
      return new Response(
        JSON.stringify({ code: '42703', message: 'column signals.notified_at does not exist' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      )
    }
    return withQueue(input, init)
  }
  t.after(() => {
    globalThis.fetch = previous
  })

  const response = recorder()
  await handler(request({ authorization: 'Bearer shibboleth' }), response)

  assert.equal(response.statusCode, 200)
  assert.equal(response.body.announced.outbox, 'unavailable')
  assert.equal(notified.length, 0)
})

// The endpoint and the deployment hold the secret in different places, changed by different
// people. When they stop matching, alerts silently stop, so the pass must fail.
test('a pass whose credential the endpoint refuses is a failure, not a quiet pass', async (t) => {
  const { lines, probes } = host(
    t,
    async (url) => {
      const symbol = decodeURIComponent(url.split('/data/market/')[1].split('?')[0])
      const body = JSON.stringify(flatChart(symbol))
      return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } })
    },
    {
      notify: () => new Response(JSON.stringify({ delivered: 1 }), { status: 200 }),
      probe: () =>
        new Response(JSON.stringify({ error: 'not authorized' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
    }
  )

  const response = recorder()
  await handler(request({ authorization: 'Bearer shibboleth' }), response)

  assert.equal(probes.length, 1, 'a quiet pass asks, because a quiet pass is every pass there is')
  assert.equal(response.statusCode, 503)
  assert.equal(response.body.ok, false)
  // The market read was fine, which is why nothing else would have flagged this.
  assert.equal(response.body.read, SWEPT_INSTRUMENTS.length)
  assert.deepEqual(response.body.unread, [])
  assert.equal(response.body.announced.credential.state, 'refused')
  assert.match(response.body.error, /would not be delivered/)
  assert.ok(
    lines.some((line) => line.startsWith('sweep ') && line.includes('"ok":false')),
    'the heartbeat wrote down that the desk is deaf'
  )
})

test('a healthy credential is checked, reported, and does not fail the pass', async (t) => {
  const { probes } = host(
    t,
    async (url) => {
      const symbol = decodeURIComponent(url.split('/data/market/')[1].split('?')[0])
      const body = JSON.stringify(flatChart(symbol))
      return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } })
    },
    { notify: () => new Response(JSON.stringify({ delivered: 1 }), { status: 200 }) }
  )

  const response = recorder()
  await handler(request({ authorization: 'Bearer shibboleth' }), response)

  assert.equal(probes.length, 1)
  assert.equal(response.statusCode, 200)
  assert.equal(response.body.ok, true)
  assert.equal(response.body.announced.credential.state, 'ok')
  assert.equal(response.body.announced.credential.recipients, 1)
})

// A brief endpoint outage is reported but doesn't fail the pass, or people learn to ignore it.
test('an endpoint having a bad minute is reported without failing the pass', async (t) => {
  const { lines } = host(
    t,
    async (url) => {
      const symbol = decodeURIComponent(url.split('/data/market/')[1].split('?')[0])
      const body = JSON.stringify(flatChart(symbol))
      return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } })
    },
    {
      notify: () => new Response(JSON.stringify({ delivered: 1 }), { status: 200 }),
      probe: () => new Response(JSON.stringify({ error: 'nope' }), { status: 502 }),
    }
  )

  const response = recorder()
  await handler(request({ authorization: 'Bearer shibboleth' }), response)

  assert.equal(response.statusCode, 200)
  assert.equal(response.body.ok, true)
  assert.equal(response.body.announced.credential.state, 'unreachable')
  assert.ok(
    lines.some((line) => line.startsWith('sweep ') && line.includes('"unreachable"')),
    'it is still written down'
  )
})
