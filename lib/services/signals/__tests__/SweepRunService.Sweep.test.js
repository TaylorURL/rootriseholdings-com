import test from 'node:test'
import assert from 'node:assert/strict'
import handler from '../../../../api/sweep.js'
import { SWEPT_INSTRUMENTS } from '../../../../src/constants/instruments/InstrumentConstants.js'
import { flatChart, host, recorder, request } from './SweepHost.js'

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
