import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

/**
 * The page's error reporter and "Script error." throws, which a browser strips of all detail
 * when a script from another site fails. Those are held back, not filed. Both directions are
 * tested, because a filter that grows to swallow real errors would fail silently.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const PAGE = readFileSync(path.join(ROOT, 'index.html'), 'utf8')

const inline = [...PAGE.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1])
const reporter = inline.find((source) => source.includes('/report'))

// Runs the reporter alone and returns what it posted and held. There is no `Worker` here, so
// reports go through `sendBeacon`, which a test can read.
function collector(scriptTags) {
  const posted = []
  const listeners = {}
  // The stylesheet retry is spread over seconds, so the test drives the clock by hand.
  const pending = []
  const sheets = []
  const reloads = []
  // Each retry is its own image, not a change to the element on the page.
  const probes = []
  const clock = { now: 0 }
  const sandbox = {
    JSON,
    URL,
    Error,
    Promise,
    Date,
    location: {
      href: 'https://www.rootriseholdings.com/app',
      search: '',
      origin: 'https://www.rootriseholdings.com',
      hostname: 'www.rootriseholdings.com',
    },
    navigator: {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) Safari/604.1',
      sendBeacon(endpoint, body) {
        posted.push(JSON.parse(body))
        return true
      },
    },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    sessionStorage: { getItem: () => null, setItem() {} },
    addEventListener(type, handler) {
      ;(listeners[type] = listeners[type] || []).push(handler)
    },
    document: {
      addEventListener() {},
      head: {
        appendChild(node) {
          sheets.push(node)
        },
      },
      createElement: (tagName) => {
        const attributes = {}
        return {
          tagName: String(tagName).toUpperCase(),
          getAttribute: (name) => (name in attributes ? attributes[name] : null),
          setAttribute(name, value) {
            attributes[name] = String(value)
          },
        }
      },
      // The scripts the page loads from other sites, which the reporter checks.
      getElementsByTagName: () => scriptTags || [],
    },
    console: { error() {}, warn() {}, trace() {}, assert() {}, log() {} },
    setTimeout(run, after) {
      pending.push({ run, due: clock.now + (Number(after) || 0) })
      return pending.length
    },
    clearTimeout(handle) {
      if (pending[handle - 1]) pending[handle - 1].run = null
    },
  }
  sandbox.Image = function Image() {
    const probe = { src: '', onload: null, onerror: null }
    probes.push(probe)
    return probe
  }
  sandbox.location.reload = () => reloads.push(true)
  sandbox.window = sandbox
  sandbox.self = sandbox
  const context = vm.createContext(sandbox)
  new vm.Script(reporter, { filename: 'https://www.rootriseholdings.com/app' }).runInContext(
    context
  )
  return {
    posted,
    /** Sends the page's own `error` listener an event, the only real way to test it. */
    throws(event) {
      for (const handler of listeners.error || []) handler({ preventDefault() {}, ...event })
    },
    /**
     * The same for rejections, where an extension's messaging failure lands, often with no
     * filename or stack.
     */
    rejects(reason) {
      for (const handler of listeners.unhandledrejection || [])
        handler({ preventDefault() {}, reason })
    },
    held() {
      return sandbox.window.__reporter.replay()
    },
    /** Moves the clock on and runs whatever the page had waiting by then. */
    tick(ms) {
      clock.now += Number(ms) || 0
      for (const task of pending.slice()) {
        if (task.run && task.due <= clock.now) {
          const run = task.run
          task.run = null
          run()
        }
      }
    },
    /** Every link the page appended to the head, in the order it asked. */
    sheets: () => sheets,
    reloads: () => reloads.length,
    /** Every try the asking has made, in the order it made them. */
    asked: () => probes.map((probe) => probe.src),
    /** What the try numbered `n` was asked for, one-based. */
    ask: (n) => (probes[n - 1] ? probes[n - 1].src : null),
    /** That try coming back refused. */
    refuse(n) {
      const probe = probes[n - 1]
      if (!probe) throw new Error(`the asking never made a try numbered ${n}`)
      if (probe.onerror) probe.onerror()
    },
    /** That try coming back with the picture on it. */
    deliver(n) {
      const probe = probes[n - 1]
      if (!probe) throw new Error(`the asking never made a try numbered ${n}`)
      if (probe.onload) probe.onload()
    },
  }
}

/** The two words, and everything the browser blanked around them. */
const MUTED = { message: 'Script error.', filename: '', lineno: 0, colno: 0, error: null }

/** The page as it is served: its own bundle, and the tracker with the attribute. */
const PAGE_SCRIPTS = [
  {
    src: 'https://www.rootriseholdings.com/assets/index-abcd1234.js',
    crossOrigin: 'anonymous',
  },
  {
    src: 'https://gujgtjqqurildqurpffh.supabase.co/functions/v1/analytics-tracker',
    crossOrigin: 'anonymous',
  },
]

test('the page still carries the reporter this file is about', () => {
  assert.ok(reporter, 'no inline script on the page names the collector any more')
})

test('a throw the browser withheld is held rather than filed', () => {
  const opaque = collector(PAGE_SCRIPTS)
  opaque.throws(MUTED)
  assert.equal(
    opaque.posted.length,
    0,
    'a throw the browser refused to describe was filed as a fault, so the queue is carrying a ticket whose message is two words and cannot ever carry more'
  )
  assert.equal(
    opaque.held().filter((entry) => entry.kind === 'opaque').length,
    1,
    'a muted throw was dropped rather than held, so a live console can no longer see that anything threw at all'
  )
})

test('a muted throw nothing on the page explains says exactly that', () => {
  const opaque = collector(PAGE_SCRIPTS)
  opaque.throws(MUTED)
  const entry = opaque.held().find((held) => held.kind === 'opaque') || {}
  // Every script on this page has the attribute, so none of them explains the throw.
  assert.match(
    entry.message || '',
    /No script on the page accounts for it/,
    'a script fetched with `crossorigin` was named as a suspect, so the reporter is no longer reading the attribute that rules it out'
  )
})

test('a tag reaching the page without the attribute is named', () => {
  const opaque = collector([
    ...PAGE_SCRIPTS,
    { src: 'https://cdn.example.com/widget.js', crossOrigin: null },
  ])
  opaque.throws(MUTED)
  const entry = opaque.held().find((held) => held.kind === 'opaque') || {}
  assert.match(
    entry.message || '',
    /cdn\.example\.com/,
    'a muted throw was held without naming what the page fetched without CORS, which is the only lead there is on one'
  )
  assert.doesNotMatch(
    entry.message || '',
    /rootriseholdings\.com|supabase\.co/,
    'a script the page fetched in CORS mode was named as a suspect in a throw it cannot have muted'
  )
})

test('a rejection naming an extension API is held rather than filed', () => {
  const injected = collector(PAGE_SCRIPTS)
  // As Safari on iOS reports it: the extension's message and no stack.
  injected.rejects({ message: 'Invalid call to runtime.sendMessage(). Tab not found.' })
  assert.equal(
    injected.posted.length,
    0,
    'a failure inside an extension’s messaging call was filed as this site’s fault, so the queue is carrying a ticket about software the site does not ship and cannot change'
  )
  assert.equal(
    injected.held().filter((entry) => entry.kind === 'rejection').length,
    1,
    'an extension’s rejection was dropped rather than held, so a live console can no longer see that anything rejected at all'
  )
})

test('the other messages only an extension can raise are held too', () => {
  for (const message of [
    'Could not establish connection. Receiving end does not exist.',
    'Extension context invalidated.',
    'The message port closed before a response was received.',
    'Error in event handler: tabs.connect is not a function',
  ]) {
    const injected = collector(PAGE_SCRIPTS)
    injected.rejects({ message })
    assert.equal(
      injected.posted.length,
      0,
      `"${message}" was filed as this site’s fault, and nothing on a page can raise it`
    )
  }
})

test('the site’s own rejections are still filed', () => {
  for (const reason of [
    {
      message: 'Failed to fetch',
      stack: 'at https://www.rootriseholdings.com/assets/i-abcd.js:1:1',
    },
    { message: 'e.session is undefined' },
    // Close to the rule but not a match: this would be the site's own error.
    { message: 'channel.sendMessage is not a function' },
  ]) {
    const real = collector(PAGE_SCRIPTS)
    real.rejects(reason)
    assert.equal(
      real.posted.length,
      1,
      `"${reason.message}" was not filed, so the extension rule has widened onto the site’s own failures and the reporter has gone quiet on them`
    )
  }
})

test('an error naming its own file is still filed', () => {
  const real = collector(PAGE_SCRIPTS)
  real.throws({
    message: 'Uncaught TypeError: e.session is undefined',
    filename: 'https://www.rootriseholdings.com/assets/index-abcd1234.js',
    lineno: 412,
    colno: 9,
    error: {
      stack:
        'TypeError: e.session is undefined\n  at https://www.rootriseholdings.com/assets/index-abcd1234.js:412:9',
    },
  })
  assert.equal(
    real.posted.length,
    1,
    'an uncaught error naming its own file was not filed, so `muted` has widened onto the site’s own faults and the reporter has gone quiet on them'
  )
})

// A failed `<img>` as the page's handler receives it, with any attributes an earlier pass set.
function image(src) {
  const attributes = {}
  const loaded = []
  return {
    tagName: 'IMG',
    src,
    getAttribute: (name) => (name in attributes ? attributes[name] : null),
    setAttribute(name, value) {
      attributes[name] = String(value)
    },
    addEventListener(type, handler) {
      if (type === 'load') loaded.push(handler)
    },
    /** The picture arriving, which is the only thing that settles the asking. */
    arrives() {
      for (const handler of loaded) handler()
    },
  }
}

const PLATE = 'https://www.rootriseholdings.com/art/briefing.svg'

test('a picture that failed is asked for again', () => {
  const page = collector(PAGE_SCRIPTS)
  const plate = image(PLATE)
  page.throws({ target: plate })
  page.tick(0)
  assert.match(
    page.ask(1) || '',
    /\/art\/briefing\.svg\?retry=1$/,
    'a first-party image that failed was left holding its failed request, so a reader who lost one request sees a broken frame for the life of the tab and nothing on the page ever asks again'
  )
})

test('the tries are spread out rather than spent at once', () => {
  const page = collector(PAGE_SCRIPTS)
  const plate = image(PLATE)
  // Every retry is refused like the first, as in an outage that outlasts the first failure.
  page.throws({ target: plate })
  page.tick(0)
  page.refuse(1)
  page.tick(0)
  assert.equal(
    page.asked().length,
    1,
    'the second try was spent in the same moment as the first, so every try lands inside the lost moment and an outage lasting longer than no time at all is indistinguishable from a file that has gone'
  )
  page.tick(1200)
  assert.match(page.ask(2) || '', /\?retry=2$/, 'the second try never came')
  page.refuse(2)
  page.tick(1400)
  assert.match(page.ask(3) || '', /\?retry=3$/, 'the third try never came')
})

test('a retry asks for the file rather than for the last retry', () => {
  const page = collector(PAGE_SCRIPTS)
  const plate = image(PLATE)
  page.throws({ target: plate })
  page.tick(0)
  page.refuse(1)
  page.tick(1200)
  assert.equal(
    page.ask(2),
    'https://www.rootriseholdings.com/art/briefing.svg?retry=2',
    'a query was stacked onto the last try, so every retry asks for a longer address than the file the page wants'
  )
})

/**
 * A retry must never cancel the one before it. Changing the visible element's `src` drops its
 * in-flight request, so on a slow connection each retry killed the last and the page reported
 * a loss it caused itself. The two tests below cover that.
 */

test('a try does not abandon the try in front of it', () => {
  const page = collector(PAGE_SCRIPTS)
  const plate = image(PLATE)
  page.throws({ target: plate })
  page.tick(0)
  // The first try doesn't answer in time, so a second one goes out.
  page.tick(2500)
  page.tick(1200)
  assert.match(page.ask(2) || '', /\?retry=2$/, 'the second try never came')
  // Now the first try arrives. It was still in flight, because the second didn't cancel it.
  page.deliver(1)
  page.tick(10000)
  assert.equal(
    page.posted.length,
    0,
    'the try the asking moved past was destroyed by the one behind it, so a picture that was on its way never arrived and the page filed a loss of its own making'
  )
  assert.equal(
    plate.src,
    'https://www.rootriseholdings.com/art/briefing.svg?retry=1',
    'the try that came back with the picture never put it on the element, so the reader is left looking at a broken frame for a file the browser has in hand'
  )
})

test('a picture a moved-past try brings back at the end files nothing', () => {
  const page = collector(PAGE_SCRIPTS)
  const plate = image(PLATE)
  // One lost request, then a connection too slow for any try to answer in time.
  page.throws({ target: plate })
  page.tick(0)
  page.tick(2500)
  page.tick(1200)
  page.tick(2500)
  page.tick(1400)
  assert.match(page.ask(3) || '', /\?retry=3$/, 'the third try never came')
  page.tick(2500)
  // The first try finally lands, as a slow file on a stalled connection does.
  page.deliver(1)
  page.tick(10000)
  assert.equal(
    page.posted.length,
    0,
    'a plate the reader was shown was filed as a picture nobody got, so this fault files again on every slow connection and no change to the file can ever close it'
  )
})

test('a picture that arrives on a retry is not filed at all', () => {
  const page = collector(PAGE_SCRIPTS)
  const plate = image(PLATE)
  page.throws({ target: plate })
  page.tick(0)
  page.deliver(1)
  page.tick(10000)
  assert.equal(
    page.posted.length,
    0,
    'a plate the reader was shown was filed as a fault, so the queue cannot tell a recovered picture from a broken frame and reads every recovery as the recovery having failed'
  )
  assert.match(
    plate.src,
    /\?retry=1$/,
    'the try that came back with the picture never put it on the element the reader is looking at'
  )
})

test('a picture the element itself gets settles the asking', () => {
  const page = collector(PAGE_SCRIPTS)
  const plate = image(PLATE)
  page.throws({ target: plate })
  page.tick(0)
  plate.arrives()
  page.tick(10000)
  assert.equal(
    page.posted.length,
    0,
    "a plate the element reported loading was filed as a picture nobody got, so the element's own word for what it is drawing counts for nothing"
  )
})

test('a picture that never arrives is filed once, under the name it has always had', () => {
  const page = collector(PAGE_SCRIPTS)
  const plate = image(PLATE)
  page.throws({ target: plate })
  page.tick(0)
  page.refuse(1)
  page.tick(1200)
  page.refuse(2)
  page.tick(1400)
  page.refuse(3)
  assert.equal(
    page.posted.length,
    0,
    'the asking was still going on and the failure was filed anyway'
  )
  page.tick(5000)
  assert.equal(
    page.posted.length,
    1,
    'a picture the reader never got went unreported, so a plate that is genuinely gone is now invisible'
  )
  assert.equal(
    page.posted[0].message,
    'Failed to load img: https://www.rootriseholdings.com/art/briefing.svg',
    'the report no longer names the whole address of the file itself, so it groups as a new fault and loses every earlier report of this one'
  )
  page.tick(5000)
  assert.equal(page.posted.length, 1, 'one missing picture was filed more than once')
})

test('a picture that never arrives leaves the plate’s own face rather than a broken frame', () => {
  const page = collector(PAGE_SCRIPTS)
  const plate = image(PLATE)
  page.throws({ target: plate })
  page.tick(0)
  page.refuse(1)
  page.tick(1200)
  page.refuse(2)
  page.tick(1400)
  page.refuse(3)
  assert.equal(
    plate.src,
    PLATE,
    'the element was given up on while the asking was still going on, so a picture that was about to arrive can no longer land on it'
  )
  page.tick(5000)
  assert.equal(page.posted.length, 1, 'a picture the reader never got went unreported')
  assert.ok(
    plate.src.indexOf('data:image/svg+xml,') === 0,
    'the reader is still left with the browser’s broken-image mark and the clipped description beside it where the plate should be'
  )
  assert.ok(
    plate.src.indexOf('viewBox') !== -1 && plate.src.indexOf('400 280') !== -1,
    'the face the element was given is not the shape the page reserved for the plate, so the panel collapses or overruns'
  )
  assert.equal(
    plate.getAttribute('data-img-lost'),
    '1',
    'nothing on the element says the plate it is drawing is an empty face rather than the file'
  )
})

test('a plate holding a picture is never given the face', () => {
  const page = collector(PAGE_SCRIPTS)
  const plate = image(PLATE)
  plate.complete = true
  plate.naturalWidth = 400
  page.throws({ target: plate })
  page.tick(0)
  page.refuse(1)
  page.tick(1200)
  page.refuse(2)
  page.tick(1400)
  page.refuse(3)
  page.tick(5000)
  assert.equal(
    plate.src,
    PLATE,
    'a plate the reader was already looking at had its picture replaced with an empty face'
  )
  assert.equal(plate.getAttribute('data-img-lost'), null, 'a plate on the screen was marked lost')
})

test('a picture a try brings back is drawn rather than the face', () => {
  const page = collector(PAGE_SCRIPTS)
  const plate = image(PLATE)
  page.throws({ target: plate })
  page.tick(0)
  page.deliver(1)
  page.tick(5000)
  assert.equal(page.posted.length, 0, 'a picture that arrived on a try was filed as one nobody got')
  assert.equal(
    plate.src,
    PLATE + '?retry=1',
    'the try that came back with the picture did not hand its address to the element'
  )
  assert.equal(
    plate.getAttribute('data-img-lost'),
    null,
    'a plate that got its picture was marked as one that never did'
  )
})

test('an image from another origin is still filed', () => {
  const page = collector(PAGE_SCRIPTS)
  const elsewhere = image('https://cdn.example.com/badge.png')
  page.throws({ target: elsewhere })
  assert.equal(
    page.posted.length,
    1,
    'an image from another origin was dropped, so the reporter has gone quiet on a request the page makes and can see fail'
  )
  assert.equal(
    page.asked().length,
    0,
    'a file another origin serves was re-requested by this page, which is not this page\u2019s to ask for again'
  )
})

/**
 * The retry timing. A try that is slow to be refused uses up the next try's time, so a budget
 * counted from the first failure ends early and reports a request still in flight.
 */

test('a try slow to come back refused still leaves room for the ones behind it', () => {
  const page = collector(PAGE_SCRIPTS)
  const plate = image(PLATE)
  // Two seconds to be refused: a stalled connection, not a missing file.
  page.throws({ target: plate })
  page.tick(0)
  page.tick(2000)
  page.refuse(1)
  page.tick(1200)
  assert.match(page.ask(2) || '', /\?retry=2$/, 'the second try never came')
  page.tick(2000)
  page.refuse(2)
  page.tick(1400)
  assert.match(
    page.ask(3) || '',
    /\?retry=3$/,
    'the third try was never issued, so a connection slow enough to need the spacing is asked twice and the page is back on the shape that was abandoned for being asked once'
  )
  assert.equal(page.posted.length, 0, 'a report went out while the asking was still going on')
})

test('a picture that arrives late is not filed as one that never came', () => {
  const page = collector(PAGE_SCRIPTS)
  const plate = image(PLATE)
  page.throws({ target: plate })
  page.tick(0)
  page.tick(2000)
  page.refuse(1)
  page.tick(3200)
  page.deliver(2)
  page.tick(10000)
  assert.equal(
    page.posted.length,
    0,
    'a plate the reader was shown was filed as a fault because a clock ran out while the request that carried it was still in flight, so the queue is told nobody got a picture that arrived'
  )
})

test('a try that neither answers nor fails is moved past rather than ending the asking', () => {
  const page = collector(PAGE_SCRIPTS)
  const plate = image(PLATE)
  page.throws({ target: plate })
  page.tick(0)
  assert.match(page.ask(1) || '', /\?retry=1$/, 'the first try never came')
  // No answer at all, so the next step has to come off a timer.
  page.tick(2500)
  page.tick(1200)
  assert.match(
    page.ask(2) || '',
    /\?retry=2$/,
    'a try that went silent stopped the asking dead, so a request that hangs is never asked again'
  )
  page.tick(2500)
  page.tick(1400)
  assert.match(page.ask(3) || '', /\?retry=3$/, 'the third try never came')
  page.tick(2500)
  page.tick(400)
  assert.equal(page.posted.length, 1, 'a picture the reader never got went unreported')
  assert.equal(
    page.posted[0].message,
    'Failed to load img: https://www.rootriseholdings.com/art/briefing.svg',
    'the report no longer names the whole address of the file itself'
  )
})

test('a plate holding a picture when the asking ends is not filed', () => {
  const page = collector(PAGE_SCRIPTS)
  const plate = image(PLATE)
  // The image has loaded and is showing, so the reader saw no fault.
  plate.complete = true
  plate.naturalWidth = 400
  page.throws({ target: plate })
  page.tick(0)
  page.refuse(1)
  page.tick(1200)
  page.refuse(2)
  page.tick(1400)
  page.refuse(3)
  page.tick(5000)
  assert.equal(
    page.posted.length,
    0,
    'a plate that was on the screen was filed as a picture nobody got, which is a ticket no change to this site can ever close'
  )
})

/** A link the page was served with, holding the file it asked for. */
function sheet(href) {
  return {
    tagName: 'LINK',
    rel: 'stylesheet',
    getAttribute: (name) => (name === 'href' ? href : null),
  }
}

const SHEET = 'https://www.rootriseholdings.com/assets/index-K5IrCnlB.css'

test('a stylesheet that comes back on a retry is not filed', () => {
  const page = collector(PAGE_SCRIPTS)
  page.throws({ target: sheet(SHEET) })
  page.tick(0)
  const retry = page.sheets()[0]
  assert.match(
    retry.href,
    /index-K5IrCnlB\.css\?retry=1$/,
    'the sheet that failed was not asked for again, so every route the reader opens after this one is drawn without its rules'
  )
  retry.onload()
  page.tick(10000)
  assert.equal(
    page.posted.length,
    0,
    'a sheet that arrived on the retry was filed as a fault anyway, so a page the reader saw whole opens a ticket that can never be closed by fixing anything'
  )
  assert.equal(
    page.reloads(),
    0,
    'the page reloaded under a reader whose stylesheet had already come back'
  )
})

test('the retries are spread out rather than spent in one moment', () => {
  const page = collector(PAGE_SCRIPTS)
  page.throws({ target: sheet(SHEET) })
  page.tick(0)
  assert.equal(page.sheets().length, 1, 'the first retry was not asked for straight away')
  page.throws({ target: page.sheets()[0] })
  page.tick(0)
  assert.equal(
    page.sheets().length,
    1,
    'the second retry went out in the same moment as the first, so both land inside the same outage and both fail for the reason the first one did'
  )
  page.tick(1200)
  assert.match(
    page.sheets()[1].href,
    /index-K5IrCnlB\.css\?retry=2$/,
    'the sheet was given up on after one retry'
  )
  page.throws({ target: page.sheets()[1] })
  page.tick(1400)
  assert.match(
    page.sheets()[2].href,
    /index-K5IrCnlB\.css\?retry=3$/,
    'the asking stopped inside the first three seconds, which is shorter than the outages this is for'
  )
  page.throws({ target: page.sheets()[2] })
  page.tick(0)
  assert.equal(
    page.reloads(),
    0,
    'the page reloaded while the file it wanted might still have been on its way'
  )
})

test('a stylesheet that never comes back is filed, once, and the page starts over', () => {
  const page = collector(PAGE_SCRIPTS)
  page.throws({ target: sheet(SHEET) })
  page.tick(0)
  page.throws({ target: page.sheets()[0] })
  page.tick(1200)
  page.throws({ target: page.sheets()[1] })
  page.tick(1400)
  page.throws({ target: page.sheets()[2] })
  page.tick(2400)
  assert.equal(
    page.posted.length,
    1,
    'a stylesheet that never arrived went unreported, so a site serving every reader a bare page says nothing about it'
  )
  assert.equal(
    page.posted[0].message,
    'Failed to load link: ' + SHEET,
    'the report names something other than the file that never arrived'
  )
  assert.equal(
    page.reloads(),
    1,
    'the document was left holding a stylesheet that is gone, when only a fresh one knows the name that replaced it'
  )
  page.tick(10000)
  assert.equal(page.posted.length, 1, 'one missing stylesheet filed more than one report')
})
