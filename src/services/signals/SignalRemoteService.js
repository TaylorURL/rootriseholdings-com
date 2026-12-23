import { loadSupabase } from '../supabase/SupabaseService.js'
import { fromRow } from '../../utils/signals/SignalRowUtility.js'

// Reads the published record. The server's sweep writes it, so every reader sees the same table.

// A page size, not a limit on what is kept: the table keeps everything.
const PAGE_SIZE = 500

/**
 * @param {object} [options]
 * @param {AbortSignal} [options.signal]
 * @returns {Promise<{signals:object[], error:string|null}>} an empty record and
 *   a stated reason rather than a throw, so a desk whose record is unreachable
 *   still renders the rest of itself
 */
export async function fetchSignals({ signal } = {}) {
  try {
    const supabase = await loadSupabase()
    const query = supabase
      .from('signals')
      .select('*')
      .order('emitted_at', { ascending: false })
      .limit(PAGE_SIZE)
    const { data, error } = signal ? await query.abortSignal(signal) : await query
    if (error) return { signals: [], error: error.message }
    return { signals: (data ?? []).map(fromRow), error: null }
  } catch (error) {
    return { signals: [], error: String(error?.message ?? error) }
  }
}

/**
 * @typedef {object} SweepPass
 * @property {number} ranAt
 * @property {string|null} origin
 * @property {number} instruments
 * @property {number} read
 * @property {number} published
 * @property {object[]} unread
 * @property {object[]} withheld
 * @property {boolean} ok
 */

/**
 * The last sweep pass, or null when the log cannot be read. Screens use it to tell "called
 * nothing" from "did not read the market".
 *
 * @param {object} [options]
 * @param {AbortSignal} [options.signal]
 * @returns {Promise<SweepPass|null>}
 */
export async function fetchLastSweep({ signal } = {}) {
  try {
    const supabase = await loadSupabase()
    const query = supabase
      .from('sweep_runs')
      .select('ran_at, origin, instruments, read, published, unread, withheld, ok')
      .order('ran_at', { ascending: false })
      .limit(1)
    const { data, error } = signal ? await query.abortSignal(signal) : await query
    if (error) return null
    const row = data?.[0]
    if (!row) return null
    return {
      ranAt: new Date(row.ran_at).getTime(),
      origin: row.origin ?? null,
      instruments: row.instruments ?? 0,
      read: row.read ?? 0,
      published: row.published ?? 0,
      unread: Array.isArray(row.unread) ? row.unread : [],
      withheld: Array.isArray(row.withheld) ? row.withheld : [],
      ok: row.ok !== false,
    }
  } catch {
    return null
  }
}
