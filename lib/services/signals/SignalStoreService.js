/**
 * Reads and writes the signals table for the sweep, converting between the engine's shape
 * (camelCase, epoch ms) and the table's (snake_case, timestamps). Writes use the service role;
 * the table lets signed-in readers select only, so the sweep is the record's only author.
 */

import { createClient } from '@supabase/supabase-js'
import { fromRow, toRow } from '../../../src/utils/signals/SignalRowUtility.js'

/** The statuses a sweep still has work to do on. */
const STANDING = ['live', 'filled']

// Reads more than one pass can announce, so it can say how many it held back; those are
// still unannounced next pass.
const OUTBOX_LIMIT = 20

// Codes for a missing column: if `notified_at` is not there yet, the sweep announces what
// it just wrote instead of reading the queue.
const MISSING_COLUMN = new Set(['42703', 'PGRST204', 'PGRST205'])

const iso = (value) => (value == null ? null : new Date(value).toISOString())

// The service-role client, or null when the host lacks its settings, so the sweep can answer
// "not configured" instead of throwing.
export function signalClient() {
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

/**
 * Only calls still standing: settled calls are never scored again, so the read stays small.
 *
 * @param {object} client
 * @returns {Promise<object[]>}
 */
export async function readStanding(client) {
  const { data, error } = await client
    .from('signals')
    .select('*')
    .in('status', STANDING)
    .order('emitted_at', { ascending: false })
  if (error) throw new Error(`reading the record failed: ${error.message}`)
  return (data ?? []).map(fromRow)
}

/**
 * Writes a sweep's outcome. New calls are inserted one at a time (a batch fails as a whole);
 * a duplicate is ignored, since the partial unique index already holds that call from an
 * overlapping sweep. Existing calls update by id. New vs existing is decided by the ids the
 * sweep reported as published, not by the id's format.
 *
 * @param {object} client
 * @param {object} args
 * @param {object[]} args.published - calls found this sweep
 * @param {object[]} args.scored - every standing call, advanced
 * @param {object[]} args.before - the same calls as they were read
 * @returns {Promise<{inserted:number, updated:number, stored:object[]}>} the
 *   rows as stored, with the table's ids, which announcements are keyed on
 */
export async function persistSweep(client, { published, scored, before }) {
  let inserted = 0
  const stored = []
  const publishedIds = new Set(published.map((signal) => signal.id))
  const fresh = scored.filter((signal) => publishedIds.has(signal.id))

  for (const signal of fresh) {
    const { data, error } = await client.from('signals').insert(toRow(signal)).select('*')
    if (!error) {
      inserted += 1
      const row = data?.[0]
      if (row) stored.push(fromRow(row))
      continue
    }
    if (error.code === '23505') continue
    throw new Error(`publishing ${signal.symbol} failed: ${error.message}`)
  }

  const priorStatus = new Map(before.map((signal) => [signal.id, signal.status]))
  const changed = scored.filter(
    (signal) => !publishedIds.has(signal.id) && priorStatus.get(signal.id) !== signal.status
  )

  for (const signal of changed) {
    const { error } = await client
      .from('signals')
      .update({
        status: signal.status,
        filled_at: iso(signal.filledAt),
        resolved_at: iso(signal.resolvedAt),
        realised_r: signal.realisedR ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', signal.id)
    if (error) throw new Error(`scoring ${signal.id} failed: ${error.message}`)
  }

  return { inserted, updated: changed.length, stored }
}

/**
 * Standing calls not yet announced, newest first, asked for on every pass, so a failed
 * delivery is retried two minutes later instead of lost.
 *
 * @param {object} client
 * @returns {Promise<{calls:object[]|null, state:string}>} `calls` is null when
 *   the queue cannot be read; the caller then announces what this pass wrote
 */
export async function readUnannounced(client) {
  try {
    const { data, error } = await client
      .from('signals')
      .select('*')
      .in('status', STANDING)
      .is('notified_at', null)
      .order('emitted_at', { ascending: false })
      .limit(OUTBOX_LIMIT)
    if (!error) return { calls: (data ?? []).map(fromRow), state: 'read' }
    if (MISSING_COLUMN.has(error.code)) return { calls: null, state: 'unavailable' }
    return { calls: null, state: String(error.message ?? error) }
  } catch (error) {
    return { calls: null, state: String(error?.message ?? error) }
  }
}

/**
 * Stamps the calls that were delivered. Never fails a pass: losing this write only means
 * the next pass offers the call again and the endpoint refuses the repeat.
 *
 * @param {object} client
 * @param {string[]} ids
 * @returns {Promise<'written'|'skipped'|'unavailable'|string>}
 */
export async function markAnnounced(client, ids) {
  if (!ids?.length) return 'skipped'
  try {
    const { error } = await client
      .from('signals')
      .update({ notified_at: new Date().toISOString() })
      .in('id', ids)
    if (!error) return 'written'
    if (MISSING_COLUMN.has(error.code)) return 'unavailable'
    return String(error.message ?? error)
  } catch (error) {
    return String(error?.message ?? error)
  }
}
