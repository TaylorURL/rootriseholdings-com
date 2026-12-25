import test from 'node:test'
import assert from 'node:assert/strict'
import { PAGE_SCRIPTS, collector } from './ReporterPage.js'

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
