/**
 * One row per user, holding the same document JournalStoreService keeps locally. Nothing here
 * throws: an unreachable account leaves the reader on the local copy.
 */

const TABLE = 'journals'

/** The Postgres code for a table that is not in the schema yet. */
const MISSING_TABLE = new Set(['42P01', 'PGRST205'])

/**
 * @typedef {object} JournalRead
 * @property {'read'|'absent'|'unavailable'|'error'} state
 * @property {object|null} record
 * @property {string|null} updatedAt
 * @property {string|null} migratedAt
 * @property {string|null} error
 */

/**
 * The journal on this account, or null if there is none yet. Uses `maybeSingle` because no
 * row is normal on a first sign-in.
 *
 * @param {object} supabase
 * @param {string} userId
 * @returns {Promise<JournalRead>}
 */
export async function fetchJournal(supabase, userId) {
  try {
    const { data, error } = await supabase
      .from(TABLE)
      .select('record, updated_at, migrated_at')
      .eq('user_id', userId)
      .maybeSingle()
    if (error) {
      if (MISSING_TABLE.has(error.code)) {
        return {
          state: 'unavailable',
          record: null,
          updatedAt: null,
          migratedAt: null,
          error: null,
        }
      }
      return {
        state: 'error',
        record: null,
        updatedAt: null,
        migratedAt: null,
        error: error.message ?? String(error),
      }
    }
    if (!data) {
      return { state: 'absent', record: null, updatedAt: null, migratedAt: null, error: null }
    }
    return {
      state: 'read',
      record: data.record ?? null,
      updatedAt: data.updated_at ?? null,
      migratedAt: data.migrated_at ?? null,
      error: null,
    }
  } catch (cause) {
    return {
      state: 'error',
      record: null,
      updatedAt: null,
      migratedAt: null,
      error: String(cause?.message ?? cause),
    }
  }
}

/**
 * `upsert`, so two tabs saving at once do not both insert. A database trigger sets `updated_at`,
 * so a wrong browser clock cannot make an old record look new.
 *
 * @param {object} supabase
 * @param {string} userId
 * @param {object} record
 * @param {object} [options]
 * @param {boolean} [options.migrated] - stamps the first copy of a browser's record to the account
 * @returns {Promise<{ok:boolean, state:'written'|'unavailable'|'error', error:string|null}>}
 */
export async function pushJournal(supabase, userId, record, { migrated = false } = {}) {
  const row = { user_id: userId, record }
  if (migrated) row.migrated_at = new Date().toISOString()
  try {
    const { error } = await supabase.from(TABLE).upsert(row, { onConflict: 'user_id' })
    if (error) {
      if (MISSING_TABLE.has(error.code)) return { ok: false, state: 'unavailable', error: null }
      return { ok: false, state: 'error', error: error.message ?? String(error) }
    }
    return { ok: true, state: 'written', error: null }
  } catch (cause) {
    return { ok: false, state: 'error', error: String(cause?.message ?? cause) }
  }
}
