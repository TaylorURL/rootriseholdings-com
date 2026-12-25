import test from 'node:test'
import assert from 'node:assert/strict'
import { PAGE_SCRIPTS, collector, reporter } from './ReporterPage.js'

/**
 * The page's error reporter. Both directions are tested: noise held back, and real errors
 * filed, because a filter that grows to swallow real errors would fail silently.
 */

/** The two words, and everything the browser blanked around them. */
const MUTED = { message: 'Script error.', filename: '', lineno: 0, colno: 0, error: null }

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
