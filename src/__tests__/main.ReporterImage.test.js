import test from 'node:test'
import assert from 'node:assert/strict'
import { PAGE_SCRIPTS, collector } from './ReporterPage.js'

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

/** A retry must never cancel the one before it, or a slow connection reports a false loss. */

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
