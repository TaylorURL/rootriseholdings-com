import test from 'node:test'
import assert from 'node:assert/strict'
import handler from '../../../../api/sweep.js'
import { SWEPT_INSTRUMENTS } from '../../../../src/constants/instruments/InstrumentConstants.js'

/** A response object that records what the handler said, rather than sending it. */
function recorder() {
  return {
    statusCode: null,
    body: null,
    headers: {},
    status(code) {
      this.statusCode = code
      return this
    },
    json(payload) {
      this.body = payload
      return this
    },
    setHeader(key, value) {
      this.headers[key] = value
    },
  }
}

const request = (headers = {}) => ({ headers })

// A sweep reads every instrument at every timeframe, so an open endpoint would let anyone spend
// the feeds' rate limit.
test('a sweep without the scheduler’s secret is refused', async (t) => {
  const previous = process.env.CRON_SECRET
  process.env.CRON_SECRET = 'shibboleth'
  t.after(() => {
    process.env.CRON_SECRET = previous
  })

  const response = recorder()
  await handler(request(), response)
  assert.equal(response.statusCode, 401)

  const wrong = recorder()
  await handler(request({ authorization: 'Bearer wrong' }), wrong)
  assert.equal(wrong.statusCode, 401)
})

// With no secret set, the endpoint refuses everyone rather than serving everyone.
test('a host with no secret configured refuses rather than opens', async (t) => {
  const previous = process.env.CRON_SECRET
  delete process.env.CRON_SECRET
  t.after(() => {
    if (previous === undefined) delete process.env.CRON_SECRET
    else process.env.CRON_SECRET = previous
  })

  const response = recorder()
  await handler(request({ authorization: 'Bearer anything' }), response)
  assert.equal(response.statusCode, 401)
})

// Missing database credentials should read as exactly that, not as a broken sweep.
test('a sweep with no record to write to says so', async (t) => {
  const previousSecret = process.env.CRON_SECRET
  const previousKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  process.env.CRON_SECRET = 'shibboleth'
  delete process.env.SUPABASE_SERVICE_ROLE_KEY
  t.after(() => {
    process.env.CRON_SECRET = previousSecret
    if (previousKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previousKey
  })

  const response = recorder()
  await handler(request({ authorization: 'Bearer shibboleth' }), response)
  assert.equal(response.statusCode, 503)
  assert.match(response.body.detail, /SUPABASE_SERVICE_ROLE_KEY/)
})

// A pass that reads nothing must not report the same as a pass that read everything and found
// nothing. The tests below keep those two apart.

/** A chart response the structure engine can read without finding a setup in it. */
function flatChart(symbol) {
  const timestamp = []
  const price = []
  for (let index = 0; index < 60; index += 1) {
    timestamp.push(1_700_000_000 + index * 3600)
    price.push(100)
  }
  return {
    chart: {
      result: [
        {
          meta: { symbol, exchangeName: 'OANDA', fullExchangeName: 'OANDA' },
          timestamp,
          indicators: {
            quote: [
              {
                open: [...price],
                high: [...price],
                low: [...price],
                close: [...price],
                volume: price.map(() => 0),
              },
            ],
          },
        },
      ],
      error: null,
    },
  }
}

/**
 * Stands the whole host up around one pass: a database that answers an empty
 * record, and a market feed that answers however the test says it does.
 */
function host(t, feed, { queue = [], notify = null, probe = null } = {}) {
  const previous = {
    secret: process.env.CRON_SECRET,
    url: process.env.SUPABASE_URL,
    key: process.env.SUPABASE_SERVICE_ROLE_KEY,
    origin: process.env.SWEEP_ORIGIN,
    hook: process.env.SIGNAL_WEBHOOK_URL,
    notifyUrl: process.env.NOTIFY_URL,
    notifySecret: process.env.NOTIFY_SECRET,
    fetch: globalThis.fetch,
    log: console.log,
    warn: console.warn,
    error: console.error,
  }
  process.env.CRON_SECRET = 'shibboleth'
  process.env.SUPABASE_URL = 'https://records.test'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role'
  process.env.SWEEP_ORIGIN = 'https://feed.test'
  delete process.env.SIGNAL_WEBHOOK_URL
  // A pass must never reach a real inbox from a test run, whatever the machine
  // it runs on happens to have set.
  delete process.env.NOTIFY_SECRET
  if (notify) {
    process.env.NOTIFY_URL = 'https://notify.test/api/notify'
    process.env.NOTIFY_SECRET = 'secret'
  } else {
    delete process.env.NOTIFY_URL
  }

  const lines = []
  console.log = (line) => lines.push(line)
  console.warn = (line) => lines.push(line)
  console.error = (line) => lines.push(line)

  const written = []
  const notified = []
  const probes = []
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.url
    if (url.startsWith('https://notify.test')) {
      // The credential check is a GET with no body, so the harness tells it from a send by method.
      if ((init?.method ?? 'GET') === 'GET') {
        probes.push(url)
        return probe
          ? probe(probes.length)
          : new Response(JSON.stringify({ project: 'root-rise', recipients: 1 }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            })
      }
      notified.push(JSON.parse(init.body))
      return notify(notified.length)
    }
    if (url.startsWith('https://records.test')) {
      if ((init?.method ?? 'GET') !== 'GET') written.push(url)
      // The announcement queue is calls nobody has been told about, not everything standing.
      const rows = url.includes('notified_at=is.null') ? queue : []
      return new Response(JSON.stringify(rows), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    return feed(url)
  }

  t.after(() => {
    globalThis.fetch = previous.fetch
    console.log = previous.log
    console.warn = previous.warn
    console.error = previous.error
    for (const [name, value] of [
      ['CRON_SECRET', previous.secret],
      ['SUPABASE_URL', previous.url],
      ['SUPABASE_SERVICE_ROLE_KEY', previous.key],
      ['SWEEP_ORIGIN', previous.origin],
      ['SIGNAL_WEBHOOK_URL', previous.hook],
      ['NOTIFY_URL', previous.notifyUrl],
      ['NOTIFY_SECRET', previous.notifySecret],
    ]) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  })

  return { lines, written, notified, probes }
}

test('a sweep that could not reach the feed is a failure, not an empty pass', async (t) => {
  const { lines } = host(t, async () => {
    throw new Error('getaddrinfo ENOTFOUND feed.test')
  })

  const response = recorder()
  await handler(request({ authorization: 'Bearer shibboleth' }), response)

  assert.equal(response.statusCode, 503)
  assert.equal(response.body.ok, false)
  assert.equal(response.body.read, 0)
  assert.equal(response.body.instruments, SWEPT_INSTRUMENTS.length)
  assert.match(response.body.error, /feed\.test/)
  // Every lost instrument is named with its reason, so nobody has to rerun the pass to find out.
  assert.equal(response.body.unread.length, SWEPT_INSTRUMENTS.length)
  assert.equal(response.body.unread[0].reason, 'unreachable')
  assert.ok(
    lines.some((line) => line.startsWith('sweep ') && line.includes('"ok":false')),
    'the pass wrote down that it failed'
  )
})

test('a sweep that read the market and found nothing is a pass', async (t) => {
  const { lines } = host(t, async (url) => {
    const symbol = decodeURIComponent(url.split('/data/market/')[1].split('?')[0])
    const body = JSON.stringify(flatChart(symbol))
    return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } })
  })

  const response = recorder()
  await handler(request({ authorization: 'Bearer shibboleth' }), response)

  assert.equal(response.statusCode, 200)
  assert.equal(response.body.ok, true)
  assert.equal(response.body.read, SWEPT_INSTRUMENTS.length)
  assert.deepEqual(response.body.unread, [])
  assert.deepEqual(response.body.withheld, [])
  assert.equal(response.body.published, 0)
  assert.ok(lines.some((line) => line.startsWith('sweep ') && line.includes('"ok":true')))
})

// A feed serving its stored copy looks fully healthy, but its prices may be hours old. The read
// still counts for scoring, but it must not publish and must be reported.
test('a pass reading the feed’s memory reports it rather than publishing from it', async (t) => {
  const { lines } = host(t, async (url) => {
    const symbol = decodeURIComponent(url.split('/data/market/')[1].split('?')[0])
    const payload = flatChart(symbol)
    payload.chart.result[0].meta.stale = true
    payload.chart.result[0].meta.staleSeconds = 1800
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  })

  const response = recorder()
  await handler(request({ authorization: 'Bearer shibboleth' }), response)

  assert.equal(response.statusCode, 200)
  assert.equal(response.body.read, SWEPT_INSTRUMENTS.length, 'the bars are still read')
  assert.deepEqual(response.body.unread, [], 'and nothing failed, which is the trap')
  assert.equal(response.body.published, 0, 'nothing is minted off a price that is not the tape')
  assert.equal(response.body.withheld.length, SWEPT_INSTRUMENTS.length)
  assert.ok(response.body.withheld.every((held) => held.reason === 'remembered'))
  // A pass reading stored copies is logged as worth a look, not as a clean sweep.
  assert.ok(lines.some((line) => line.startsWith('sweep ') && line.includes('remembered')))
})

test('a pass writes its heartbeat whether or not it found anything', async (t) => {
  const { written } = host(t, async (url) => {
    const symbol = decodeURIComponent(url.split('/data/market/')[1].split('?')[0])
    return new Response(JSON.stringify(flatChart(symbol)), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  })

  const response = recorder()
  await handler(request({ authorization: 'Bearer shibboleth' }), response)

  assert.equal(response.body.published, 0)
  assert.equal(response.body.heartbeat, 'written')
  assert.ok(
    written.some((url) => url.includes('/sweep_runs')),
    'the pass is recorded even though it published nothing'
  )
})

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
