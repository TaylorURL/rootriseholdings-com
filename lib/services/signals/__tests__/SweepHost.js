/** A response object that records what the handler said, rather than sending it. */
export function recorder() {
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

export const request = (headers = {}) => ({ headers })

/** A chart response the structure engine can read without finding a setup in it. */
export function flatChart(symbol) {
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
export function host(t, feed, { queue = [], notify = null, probe = null } = {}) {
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
