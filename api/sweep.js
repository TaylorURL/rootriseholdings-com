/**
 * Run by the Vercel cron so setups are found with no tab open. Safe to run twice: publishing
 * skips standing fingerprints. A pass that reads nothing or cannot notify answers 503; one whose
 * calls the notify endpoint did not deliver answers 200 and records its row as not ok.
 */

import { sweep } from '../src/utils/signals/SignalEngineUtility.js'
import { setFeedOrigin } from '../src/services/markets/ChartFeedService.js'
import { clearCandleCache } from '../src/services/markets/CandleService.js'
import { ORIGIN } from '../src/constants/routes/RouteMetaConstants.js'
import {
  markAnnounced,
  persistSweep,
  readStanding,
  readUnannounced,
  signalClient,
} from '../lib/services/signals/SignalStoreService.js'
import { recordSweepRun } from '../lib/services/signals/SweepRunService.js'
import { announce, verifyNotifyCredential } from '../lib/services/notifications/AnnounceService.js'

// Feeds, record, heartbeat and up to four notifications with retries outgrow the default limit.
export const config = { maxDuration: 60 }

// Half the limit for feed reads: a stalled upstream has no timeout of its own, and the record
// and announcements need the other half.
const FEED_BUDGET_MS = 30_000

/**
 * The site's own origin, not the request's host: generated deployment hostnames redirect
 * server calls to a sign-in page. `SWEEP_ORIGIN` points a pass somewhere else on purpose.
 */
function originFor() {
  const explicit = process.env.SWEEP_ORIGIN
  return (explicit || ORIGIN).replace(/\/$/, '')
}

// Vercel cron sends CRON_SECRET as a bearer token; an open endpoint would spend the feed's rate limit.
function authorized(request) {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  const header = request.headers.authorization ?? ''
  return header === `Bearer ${secret}`
}

export default async function handler(request, response) {
  if (!authorized(request)) {
    response.status(401).json({ error: 'unauthorized' })
    return
  }

  const client = signalClient()
  if (!client) {
    response.status(503).json({
      error: 'the record is not configured',
      detail: 'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set on the host.',
    })
    return
  }

  const origin = originFor()
  setFeedOrigin(origin)
  // The candle cache is built for a browser tab; a warm function would reuse the last pass's bars.
  clearCandleCache()

  const startedAt = Date.now()
  try {
    const before = await readStanding(client)
    const outcome = await sweep({
      signals: before,
      abort: AbortSignal.timeout(FEED_BUDGET_MS),
      now: startedAt,
    })
    const read = Object.keys(outcome.reads).length

    // Writes on every pass: deadlines age by the clock, and a pass that read nothing changes nothing.
    const { stored, ...written } = await persistSweep(client, {
      published: outcome.published,
      scored: outcome.signals,
      before,
    })

    // Announce after the write: an alert with no record behind it cannot be checked. Announces
    // what the record says is unannounced, so a call the last pass failed to deliver is retried.
    const outbox = await readUnannounced(client)
    // Only email retries the queue; the webhook gets just this pass's calls, or it would repost
    // an undelivered call every pass until it expires.
    const delivery = await announce(outbox.calls ?? stored, { fresh: stored })
    const announced = {
      ...delivery,
      outbox: outbox.state,
      stamped: await markAnnounced(client, delivery.delivered),
    }

    // A delivery proves the credential; otherwise check it every pass (the check mails nobody).
    announced.credential =
      delivery.email.sent > 0
        ? { state: 'ok', status: 200, recipients: null, error: null, proven: 'by delivery' }
        : await verifyNotifyCredential()

    const ms = Date.now() - startedAt
    const blind = read === 0 && outcome.attempted > 0
    // A refused credential means nobody hears about any call, however well the pass read.
    const deaf = announced.credential.state === 'refused'
    // Any other way the endpoint fails leaves calls unheard too: a call it did not deliver (it stays
    // unannounced and is retried next pass), an endpoint that did not answer the check, or one that
    // holds nobody to tell. The pass still answers 200, but its row says it was not clean, so Job
    // Watch tickets a run of them.
    const undelivered =
      announced.email.failed > 0 ||
      announced.credential.state === 'unreachable' ||
      announced.credential.recipients === 0
    const heartbeat = await recordSweepRun(client, {
      origin,
      instruments: outcome.attempted,
      read,
      published: outcome.published.length,
      inserted: written.inserted,
      updated: written.updated,
      unread: outcome.unread,
      withheld: outcome.withheld,
      ok: !blind && !deaf && !undelivered,
      ms,
    })

    const body = {
      ok: !blind && !deaf && !undelivered,
      origin,
      standing: before.length,
      instruments: outcome.attempted,
      read,
      unread: outcome.unread,
      // Answered but not fit to publish from (stale reads); counted in `read` too.
      withheld: outcome.withheld,
      published: outcome.published.length,
      ...written,
      announced,
      heartbeat,
      ms,
    }

    // Read nothing: a failure, and the cron can only see it through the status.
    if (blind) {
      body.error = `no instrument answered from ${origin}`
      console.error(`sweep ${JSON.stringify(body)}`)
      response.setHeader('Cache-Control', 'no-store')
      response.status(503).json(body)
      return
    }

    // Cannot notify anyone: reported like a blind pass, through the status.
    if (deaf) {
      body.error = announced.credential.error
      console.error(`sweep ${JSON.stringify(body)}`)
      response.setHeader('Cache-Control', 'no-store')
      response.status(503).json(body)
      return
    }

    if (undelivered) {
      body.error =
        announced.email.error ??
        announced.credential.error ??
        'the notifications endpoint holds no recipients, so a call would reach nobody'
    }

    const line = `sweep ${JSON.stringify(body)}`
    // A failed announcement has no other place it shows up, so it gets a warning.
    if (
      outcome.unread.length > 0 ||
      outcome.withheld.length > 0 ||
      announced.error ||
      announced.credential.state === 'unreachable' ||
      announced.credential.recipients === 0
    )
      console.warn(line)
    else console.log(line)

    response.setHeader('Cache-Control', 'no-store')
    response.status(200).json(body)
  } catch (error) {
    const failure = {
      ok: false,
      origin,
      error: String(error?.message ?? error),
      ms: Date.now() - startedAt,
    }
    // A thrown pass still writes a heartbeat row, or the last good row looks current.
    // recordSweepRun never throws.
    failure.heartbeat = await recordSweepRun(client, {
      origin,
      instruments: 0,
      read: 0,
      published: 0,
      inserted: 0,
      updated: 0,
      unread: [],
      withheld: [],
      ok: false,
      ms: failure.ms,
    })
    console.error(`sweep ${JSON.stringify(failure)}`)
    response.setHeader('Cache-Control', 'no-store')
    response.status(500).json(failure)
  }
}
