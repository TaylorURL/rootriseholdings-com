/**
 * Writes one row per sweep pass, so there is a way to tell a quiet market from a sweep that
 * stopped. It never fails a pass: a refused write is reported in the response instead.
 */

// Database codes for a missing table: a deploy can land before the table exists.
const MISSING_TABLE = new Set(['42P01', 'PGRST205'])

// Codes for a missing column: the write is retried without that field, and says which it dropped.
const MISSING_COLUMN = new Set(['42703', 'PGRST204'])

/**
 * Writes one pass's heartbeat.
 *
 * @param {object} client - the service-role client
 * @param {object} run
 * @param {string} run.origin - where the pass pointed its feed reads
 * @param {number} run.instruments - how many it set out to read
 * @param {number} run.read - how many answered
 * @param {number} run.published
 * @param {number} run.inserted
 * @param {number} run.updated
 * @param {{symbol:string, reason:string, detail:string|null}[]} run.unread
 * @param {{symbol:string, reason:string, detail:string|null}[]} [run.withheld]
 * @param {boolean} run.ok
 * @param {number} run.ms
 * @returns {Promise<'written'|'unavailable'|string>} the failure's own words
 *   where there was one, so the sweep's answer can carry it
 */
export async function recordSweepRun(client, run) {
  const row = {
    ran_at: new Date().toISOString(),
    origin: run.origin || null,
    instruments: run.instruments,
    read: run.read,
    published: run.published,
    inserted: run.inserted ?? 0,
    updated: run.updated ?? 0,
    unread: run.unread ?? [],
    withheld: run.withheld ?? [],
    ok: run.ok,
    ms: run.ms ?? null,
  }

  try {
    const { error } = await client.from('sweep_runs').insert(row)
    if (!error) return 'written'
    if (MISSING_TABLE.has(error.code)) return 'unavailable'
    if (!MISSING_COLUMN.has(error.code)) return String(error.message ?? error)

    const { withheld: _withheld, ...older } = row
    const retried = await client.from('sweep_runs').insert(older)
    if (!retried.error) return 'written without withheld'
    if (MISSING_TABLE.has(retried.error.code)) return 'unavailable'
    return String(retried.error.message ?? retried.error)
  } catch (error) {
    return String(error?.message ?? error)
  }
}
