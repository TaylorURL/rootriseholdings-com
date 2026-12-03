import test from 'node:test'
import assert from 'node:assert/strict'
import marketHandler from '../../../../api/market.js'
import {
  FEED_REASONS,
  describeFeedFailure,
  fetchChart,
  setFeedOrigin,
} from '../ChartFeedService.js'

// An unknown ticker and a total outage once gave the same answer (an empty 200), so the desk
// read as unpriced. These tests keep the two apart.

/** A response object that records what the handler said rather than sending it. */
function recorder() {
  return {
    statusCode: null,
    body: null,
    headers: {},
    status(code) {
      this.statusCode = code
      return this
    },
    setHeader(key, value) {
      this.headers[key] = value
    },
    send(text) {
      this.body = text
    },
    json(payload) {
      this.body = JSON.stringify(payload)
      return this
    },
    parsed() {
      return JSON.parse(this.body)
    },
  }
}

const request = (symbol, query = 'interval=1h&range=1mo') => ({
  url: `/api/market?symbol=${encodeURIComponent(symbol)}&${query}`,
  headers: { host: 'www.rootriseholdings.com' },
})

/** Swaps the platform fetch for the duration of one test. */
function stubFetch(t, responder) {
  const original = globalThis.fetch
  globalThis.fetch = responder
  t.after(() => {
    globalThis.fetch = original
  })
}

const refusing = (count) => async () => {
  count.calls += 1
  return { ok: false, status: 500, text: async () => '', json: async () => ({}) }
}

const CHART = {
  chart: {
    result: [
      {
        meta: { symbol: '^GSPC', exchangeName: 'SNP', regularMarketPrice: 5000 },
        timestamp: [1_700_000_000, 1_700_003_600],
        indicators: {
          quote: [{ open: [1, 2], high: [3, 4], low: [0, 1], close: [2, 3], volume: [1, 1] }],
        },
      },
    ],
    error: null,
  },
}

test('a ticker no upstream carries is refused rather than answered empty', async (t) => {
  const count = { calls: 0 }
  stubFetch(t, refusing(count))

  const response = recorder()
  await marketHandler(request('XAUUSD'), response)

  assert.equal(response.statusCode, 404)
  const payload = response.parsed()
  assert.deepEqual(payload.chart.result, [])
  assert.equal(payload.chart.error.code, 'Not Found')
  assert.match(payload.chart.error.description, /XAUUSD/)
  // An unknown ticker must not use an upstream request: a throttle earned on it would block
  // every real instrument.
  assert.equal(count.calls, 0)
})

test('an instrument the site carries and cannot price says so on the payload', async (t) => {
  const count = { calls: 0 }
  stubFetch(t, refusing(count))

  const response = recorder()
  await marketHandler(request('^GSPC'), response)

  const payload = response.parsed()
  assert.deepEqual(payload.chart.result, [])
  assert.equal(payload.chart.error.code, 'Unavailable')
  assert.notEqual(payload.chart.error, null)
  // A failure must not outlive the condition that produced it.
  assert.equal(response.headers['Cache-Control'].includes('stale-while-revalidate'), false)
  assert.ok(count.calls > 0, 'the upstreams were actually tried')
})

test('the two refusals are told apart by their answers, not only by their status', async (t) => {
  stubFetch(t, refusing({ calls: 0 }))

  const unknown = recorder()
  await marketHandler(request('XAUUSD'), unknown)
  const carried = recorder()
  await marketHandler(request('^GSPC'), carried)

  assert.notEqual(unknown.statusCode, carried.statusCode)
  assert.notEqual(unknown.parsed().chart.error.code, carried.parsed().chart.error.code)
})

test('a served chart names the tier that answered it', async (t) => {
  stubFetch(t, async () => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify(CHART),
    json: async () => CHART,
  }))

  const response = recorder()
  await marketHandler(request('^GSPC'), response)

  const meta = response.parsed().chart.result[0].meta
  assert.equal(response.statusCode, 200)
  assert.equal(meta.feedTier, 'public')
  // Any source but the keyed feed may be on a different scale, so the payload says so.
  assert.equal(meta.degraded, true)
})

test('a feed read reports why it produced no series', async (t) => {
  setFeedOrigin('')
  t.after(() => setFeedOrigin(''))

  stubFetch(t, async () => {
    throw new Error('getaddrinfo ENOTFOUND')
  })
  const unreachable = await fetchChart('^GSPC', { interval: '1h', range: '1mo' })
  assert.equal(unreachable.ok, false)
  assert.equal(unreachable.reason, FEED_REASONS.unreachable)

  globalThis.fetch = async () => ({ ok: false, status: 404, json: async () => ({}) })
  const refused = await fetchChart('^GSPC', { interval: '1h', range: '1mo' })
  assert.equal(refused.reason, FEED_REASONS.refused)

  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      chart: { result: [], error: { code: 'Unavailable', description: 'no' } },
    }),
  })
  const unpriced = await fetchChart('^GSPC', { interval: '1h', range: '1mo' })
  assert.equal(unpriced.reason, FEED_REASONS.unpriced)

  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => CHART })
  const served = await fetchChart('^GSPC', { interval: '1h', range: '1mo' })
  assert.equal(served.ok, true)
  assert.equal(served.candles.length, 2)
})

test('every reason a read can fail for has something a reader can be told', () => {
  for (const reason of Object.values(FEED_REASONS)) {
    const sentence = describeFeedFailure({ reason })
    assert.match(sentence, /[a-z]/)
    assert.notEqual(sentence, describeFeedFailure({ reason: 'nothing-like-this' }))
  }
})

// A stored copy looks just like a live read, so the desk once published prices hours old.
// The copy now says how old it is, and past a few bars it isn't served.
test('a stored copy says how far behind the tape it is', async (t) => {
  let live = true
  stubFetch(t, async () => {
    if (live) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(CHART),
        json: async () => CHART,
      }
    }
    return { ok: false, status: 429, text: async () => '', json: async () => ({}) }
  })

  const warm = recorder()
  await marketHandler(request('^GSPC', 'interval=15m&range=5d'), warm)
  assert.equal(warm.parsed().chart.result[0].meta.stale, undefined, 'a live read is not stale')

  live = false
  const remembered = recorder()
  await marketHandler(request('^GSPC', 'interval=15m&range=5d'), remembered)

  const meta = remembered.parsed().chart.result[0].meta
  assert.equal(meta.stale, true)
  assert.equal(typeof meta.staleSeconds, 'number', 'the age is on the payload, not implied by it')
  // A stored copy is degraded whichever source filled it.
  assert.equal(meta.degraded, true)
})

test('a stored copy too far behind the tape is not served at all', async (t) => {
  let live = true
  stubFetch(t, async () => {
    if (live) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(CHART),
        json: async () => CHART,
      }
    }
    return { ok: false, status: 429, text: async () => '', json: async () => ({}) }
  })

  const warm = recorder()
  await marketHandler(request('^DJI', 'interval=15m&range=5d'), warm)
  assert.equal(warm.statusCode, 200)

  // Three 15-minute bars old is too old: an honest empty answer beats an undated full one.
  const clock = Date.now
  Date.now = () => clock() + 46 * 60 * 1000
  t.after(() => {
    Date.now = clock
  })

  live = false
  const expired = recorder()
  await marketHandler(request('^DJI', 'interval=15m&range=5d'), expired)
  assert.deepEqual(expired.parsed().chart.result, [], 'the memory was dropped rather than served')
  assert.equal(expired.parsed().chart.error.code, 'Unavailable')
})
