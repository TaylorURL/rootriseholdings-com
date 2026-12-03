/**
 * Sends new calls from the sweep to phones: email through the taylorurl.com notifications
 * endpoint (which holds the recipients and mail credentials) and a generic webhook.
 * Runs after the record is written, and a failed send never fails the pass.
 * Only email retries unannounced calls, since its idempotency key stops repeats; the webhook
 * gets only this pass's calls, unless email is not set up, then it drains the queue itself.
 */

import {
  INSTRUMENT_META,
  decimalsForInstrument,
} from '../../../src/constants/instruments/InstrumentConstants.js'
import { ORIGIN } from '../../../src/constants/routes/RouteMetaConstants.js'

/** Where the notifications endpoint lives when the host does not name one. */
const DEFAULT_NOTIFY_URL = 'https://www.taylorurl.com/api/notify'

/** Which of the studio's projects the endpoint should send as. */
const DEFAULT_NOTIFY_PROJECT = 'root-rise'

// The endpoint caps its own fan-out below 8 seconds; the webhook is a single post and gets less.
const NOTIFY_TIMEOUT_MS = 8000
const WEBHOOK_TIMEOUT_MS = 4000

// Shorter than a send: the check only looks up one row.
const PROBE_TIMEOUT_MS = 4000

// One retry, under the same idempotency key, because a timed-out post may have landed.
// A refusal by the far end is not retried: it would fail the same way.
const RETRY_MS = 1500

// A dozen calls at once is rare or a fault; send a few and say how many were held back
// (they stay unannounced for the next pass).
const MAX_PER_SWEEP = 4

// The endpoint's own length limits, applied here so a long value is not cut mid-price.
const SUBJECT_LIMIT = 140
const VALUE_LIMIT = 160
const BODY_LIMIT = 4000

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const oneLine = (value, limit) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, limit)

function price(value, symbol) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '-'
  return value.toFixed(decimalsForInstrument(symbol))
}

function displayName(signal) {
  return INSTRUMENT_META[signal.symbol]?.displaySymbol ?? signal.symbol
}

function rewardToRisk(signal) {
  return Number.isFinite(signal.rewardToRisk) ? `${signal.rewardToRisk.toFixed(2)}:1` : '-'
}

/** The four numbers an order is written from, at the instrument's own precision. */
function levels(signal) {
  return [
    ['Entry', price(signal.entry, signal.symbol)],
    ['Stop', price(signal.stop, signal.symbol)],
    ['Target', price(signal.target, signal.symbol)],
    ['R:R', rewardToRisk(signal)],
  ]
}

/**
 * One call as label/value pairs, built once so the webhook line and the email agree to the cent.
 *
 * @param {object} signal
 * @returns {[string, string][]}
 */
function ticketFor(signal) {
  return [
    ['Instrument', displayName(signal)],
    ['Side', signal.side],
    ['Grade', signal.grade],
    ['Setup', signal.setup],
    ['Timeframe', signal.timeframe],
    ...levels(signal),
  ].map(([label, value]) => [label, oneLine(value, VALUE_LIMIT)])
}

/**
 * One call as a single line with everything an order needs, in ticket order.
 *
 * @param {object} signal
 * @returns {string}
 */
export function describeForPush(signal) {
  const head = `${signal.side} ${displayName(signal)} · ${signal.grade} ${signal.setup} · ${signal.timeframe}`
  return [head, ...levels(signal).map(([label, value]) => `${label} ${value}`)].join(' | ')
}

// Urgency decides who is reached and whether a phone treats it as urgent: A+ breaks through
// quiet modes. A published call is never `info`; that level is for the daily briefing.
function severityFor(signal) {
  return signal.grade === 'A+' ? 'urgent' : 'warning'
}

// The record's id (or the fingerprint before it has one), so the endpoint refuses a repeat
// instead of alerting twice.
function keyFor(signal) {
  const identity = String(signal.id ?? signal.fingerprint ?? '')
  return `signal:${identity.replace(/[^A-Za-z0-9:_.-]/g, '-').slice(0, 180)}`
}

/**
 * One call in the shape the notifications endpoint reads.
 *
 * @param {object} signal
 * @param {object} [options]
 * @param {string} [options.link] - where the message points back to
 * @returns {object} the exact JSON body posted
 */
export function notificationFor(signal, { link = `${ORIGIN}/app/signals` } = {}) {
  const reasons = Array.isArray(signal.reasons) ? signal.reasons.filter(Boolean) : []
  const notification = {
    subject: oneLine(`${signal.grade} ${signal.side} on ${displayName(signal)}`, SUBJECT_LIMIT),
    severity: severityFor(signal),
    lines: ticketFor(signal),
    idempotency_key: keyFor(signal),
  }
  if (reasons.length > 0) notification.body = reasons.join('\n').slice(0, BODY_LIMIT)
  if (link) notification.link = { url: link }
  return notification
}

async function readJson(response) {
  if (typeof response?.json !== 'function') return null
  try {
    return await response.json()
  } catch {
    return null
  }
}

// One post to the notifications endpoint. A 200 that reached no recipients counts as a failure
// (not retried, since it is a setting), and the call stays unannounced.
async function post(notification, { url, secret, project, fetcher }) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), NOTIFY_TIMEOUT_MS)
  try {
    const response = await fetcher(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secret}`,
        'X-Notify-Project': project,
      },
      body: JSON.stringify(notification),
      signal: controller.signal,
    })
    if (!response.ok) {
      return {
        ok: false,
        retry: response.status >= 500,
        error: `the notifications endpoint answered ${response.status}`,
      }
    }
    const answer = await readJson(response)
    if (answer?.duplicate === true) return { ok: true, duplicate: true }
    if (Number(answer?.delivered ?? 0) > 0) return { ok: true, duplicate: false }
    const said = answer?.reason ? `: ${answer.reason}` : ''
    return { ok: false, retry: false, error: `the notification reached nobody${said}` }
  } catch (error) {
    return { ok: false, retry: true, error: String(error?.message ?? error) }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Checks, without sending anything, that this deployment's secret still matches the endpoint.
 * They are changed in different places (a database row and a Vercel variable read at deploy),
 * so they can drift while everything looks healthy. A refusal means a stale secret and should
 * fail the pass; other errors report as unreachable. Also returns the recipient count.
 *
 * @param {object} [options]
 * @param {string} [options.url] - the notifications endpoint
 * @param {string} [options.project] - which project it sends as
 * @param {string} [options.secret] - the bearer secret to test
 * @param {typeof fetch} [options.fetcher]
 * @returns {Promise<{state:'ok'|'refused'|'unreachable'|'unconfigured',
 *   status:number|null, recipients:number|null, error:string|null}>}
 */
export async function verifyNotifyCredential(options = {}) {
  const {
    url = process.env.NOTIFY_URL || DEFAULT_NOTIFY_URL,
    project = process.env.NOTIFY_PROJECT || DEFAULT_NOTIFY_PROJECT,
    secret = process.env.NOTIFY_SECRET,
    fetcher = fetch,
  } = options

  const answer = { state: 'unconfigured', status: null, recipients: null, error: null }
  if (!secret || !url) return answer

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS)
  try {
    const response = await fetcher(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${secret}`, 'X-Notify-Project': project },
      signal: controller.signal,
    })
    if (response.ok) {
      const record = await readJson(response)
      const recipients = Number(record?.recipients ?? 0)
      return {
        state: 'ok',
        status: response.status,
        recipients: Number.isFinite(recipients) ? recipients : null,
        error: null,
      }
    }
    // The endpoint gives the same answer for a missing header, a wrong secret and a wrong slug,
    // so this can only say the secret does not match.
    if (response.status === 401 || response.status === 403) {
      return {
        state: 'refused',
        status: response.status,
        recipients: null,
        error: `the notifications endpoint refused this deployment's credential for ${project}, so an alert would not be delivered`,
      }
    }
    return {
      state: 'unreachable',
      status: response.status,
      recipients: null,
      error: `the notifications endpoint answered ${response.status} to a credential check`,
    }
  } catch (error) {
    return {
      state: 'unreachable',
      status: null,
      recipients: null,
      error: String(error?.message ?? error),
    }
  } finally {
    clearTimeout(timer)
  }
}

async function deliver(signal, context) {
  const notification = notificationFor(signal, { link: context.link })
  let outcome = await post(notification, context)
  if (!outcome.ok && outcome.retry) {
    await context.wait(RETRY_MS)
    outcome = await post(notification, context)
  }
  return {
    id: signal.id,
    key: notification.idempotency_key,
    subject: notification.subject,
    ...outcome,
  }
}

// One post per call, because the endpoint's idempotency is per notification.
async function sendAll(going, context) {
  const settled = await Promise.allSettled(going.map((signal) => deliver(signal, context)))
  const results = settled.map((entry, index) =>
    entry.status === 'fulfilled'
      ? entry.value
      : { id: going[index].id, ok: false, error: String(entry.reason?.message ?? entry.reason) }
  )
  const refused = results.filter((result) => !result.ok)
  return {
    delivered: results.filter((result) => result.ok && result.id).map((result) => result.id),
    failed: refused.length,
    error: refused[0]?.error ?? null,
    // Names the failed calls, so someone asking why a call never arrived gets an answer.
    unsent: refused.map(({ key, subject, error }) => ({ key, subject, error })),
  }
}

async function postWebhook(going, held, { url, fetcher }) {
  const lines = going.map((signal) => describeForPush(signal))
  if (held > 0) lines.push(`(${held} more not shown. The desk has the full record.)`)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), WEBHOOK_TIMEOUT_MS)
  try {
    const response = await fetcher(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // `content` is what Discord reads and `text` is what most other receivers read.
      body: JSON.stringify({ content: lines.join('\n'), text: lines.join('\n') }),
      signal: controller.signal,
    })
    if (!response.ok) return { ok: false, error: `webhook answered ${response.status}` }
    return { ok: true, error: null }
  } catch (error) {
    return { ok: false, error: String(error?.message ?? error) }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Announces calls the record has not announced yet. "Nowhere to send" and "nothing to send"
 * are reported apart. `delivered` follows email where it is set up (the webhook otherwise);
 * a call nothing carried stays unstamped for the next pass.
 *
 * @param {object[]} calls - standing calls the record has not marked announced
 * @param {object} [options]
 * @param {object[]} [options.fresh] - the calls this pass minted, which the webhook
 *   carries when email is set up; omitted means every call is new
 * @param {string} [options.url] - the generic webhook to post to
 * @param {string} [options.notifyUrl] - the notifications endpoint
 * @param {string} [options.notifyProject] - which project it sends as
 * @param {string} [options.notifySecret] - the project's bearer secret
 * @param {string} [options.link] - where the message points back to
 * @param {typeof fetch} [options.fetcher]
 * @param {(ms:number)=>Promise<void>} [options.wait]
 * @returns {Promise<{sent:number, held:number, delivered:string[], configured:boolean,
 *   error:string|null, email:object, webhook:object}>} `delivered` is the ids
 *   the record may now mark as told; `email.unsent` names the ones it may not
 */
export async function announce(calls, options = {}) {
  const {
    fresh = null,
    url = process.env.SIGNAL_WEBHOOK_URL,
    notifyUrl = process.env.NOTIFY_URL || DEFAULT_NOTIFY_URL,
    notifyProject = process.env.NOTIFY_PROJECT || DEFAULT_NOTIFY_PROJECT,
    notifySecret = process.env.NOTIFY_SECRET,
    link = `${ORIGIN}/app/signals`,
    fetcher = fetch,
    wait = pause,
  } = options

  const email = {
    configured: Boolean(notifySecret && notifyUrl),
    sent: 0,
    failed: 0,
    error: null,
    unsent: [],
  }
  const webhook = { configured: Boolean(url), sent: 0, error: null }
  const quiet = { sent: 0, held: 0, delivered: [], error: null, email, webhook }

  if (!email.configured && !webhook.configured) return { ...quiet, configured: false }
  if (!calls.length) return { ...quiet, configured: true }

  const going = calls.slice(0, MAX_PER_SWEEP)
  const held = calls.length - going.length

  // Where email is set up, the webhook skips calls email is still retrying, or it would
  // repost them every two minutes; without email it carries the whole slice.
  const minted = fresh ? new Set(fresh.map((signal) => signal.id)) : null
  const carrying =
    email.configured && minted ? going.filter((signal) => minted.has(signal.id)) : going

  const [mailed, posted] = await Promise.all([
    email.configured
      ? sendAll(going, {
          url: notifyUrl,
          secret: notifySecret,
          project: notifyProject,
          link,
          fetcher,
          wait,
        })
      : null,
    webhook.configured && carrying.length > 0
      ? postWebhook(carrying, held, { url, fetcher })
      : null,
  ])

  email.sent = mailed?.delivered.length ?? 0
  email.failed = mailed?.failed ?? 0
  email.error = mailed?.error ?? null
  email.unsent = mailed?.unsent ?? []
  webhook.sent = posted?.ok ? carrying.length : 0
  webhook.error = posted?.error ?? null

  const reached = new Set(mailed?.delivered ?? [])
  if (posted?.ok) for (const signal of carrying) reached.add(signal.id)

  const stamps = email.configured
    ? (mailed?.delivered ?? [])
    : posted?.ok
      ? carrying.map((signal) => signal.id)
      : []

  return {
    sent: reached.size,
    held,
    delivered: stamps.filter(Boolean),
    configured: true,
    error: email.error ?? webhook.error,
    email,
    webhook,
  }
}
