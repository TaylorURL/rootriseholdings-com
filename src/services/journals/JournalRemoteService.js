import { rebaseJournal, reconcile, sameRecord } from '../../utils/journals/JournalMergeUtility.js'

/**
 * One row per user, holding the same document JournalStoreService keeps locally. Nothing here
 * throws: an unreachable account leaves the reader on the local copy.
 */

const TABLE = 'journals'

/** The Postgres code for a table that is not in the schema yet. */
const MISSING_TABLE = new Set(['42P01', 'PGRST205'])

/** The Postgres code for a row that already exists. */
const DUPLICATE_ROW = '23505'

/** Long enough for the clock to pass the second a version was stamped in. */
const NEXT_SECOND_MS = 1100

/** How many unanswered saves are remembered, to recognise one that landed after all. */
const MAX_UNSURE = 5

/** How many times one save merges and tries again when other devices keep writing. */
const MAX_TRIES = 4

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

function newerThan(version) {
  return new Date(Math.max(Date.now(), Date.parse(version) + 1000)).toISOString()
}

/**
 * Writes only over the version that was read, so a save made elsewhere since is never lost. The
 * version sent is always newer than the one read; a database trigger may stamp its own over it.
 *
 * @param {object} supabase
 * @param {string} userId
 * @param {object} record
 * @param {object} [options]
 * @param {string|null} [options.updatedAt] - the version read, or null when there was no row
 * @param {boolean} [options.migrated] - stamps the first copy of a browser's record to the account
 * @returns {Promise<{ok:boolean, state:'written'|'conflict'|'unmoved'|'unavailable'|'error', updatedAt:string|null, error:string|null}>}
 */
export async function pushJournal(
  supabase,
  userId,
  record,
  { updatedAt = null, migrated = false } = {}
) {
  const row = { record }
  if (migrated) row.migrated_at = new Date().toISOString()
  const failed = (state, error = null) => ({ ok: false, state, updatedAt: null, error })
  try {
    const table = supabase.from(TABLE)
    const write = updatedAt
      ? table
          .update({ ...row, updated_at: newerThan(updatedAt) })
          .eq('user_id', userId)
          .eq('updated_at', updatedAt)
      : table.insert({ user_id: userId, ...row })
    const { data, error } = await write.select('updated_at')
    if (error) {
      if (MISSING_TABLE.has(error.code)) return failed('unavailable')
      if (error.code === DUPLICATE_ROW) return failed('conflict')
      return failed('error', error.message ?? String(error))
    }
    if (!data?.length) return failed('conflict')
    // The same version again cannot tell this save from another one, so it does not count.
    if (data[0].updated_at === updatedAt) return failed('unmoved')
    return { ok: true, state: 'written', updatedAt: data[0].updated_at, error: null }
  } catch (cause) {
    return failed('error', String(cause?.message ?? cause))
  }
}

/**
 * Brings the account and this browser's journal into line. The first call for an account reads
 * it and merges; later ones save the edits made since `known`.
 *
 * @param {object} supabase
 * @param {string} userId
 * @param {object} journal
 * @param {{record:object|null, updatedAt:string|null, unsure?:object[]}|null} known - the account as last read or written
 * @returns {Promise<{ok:boolean, outcome:string|null, error:string|null, known:object|null}>}
 *   `known.record` is the journal both sides now hold
 */
export async function syncJournal(supabase, userId, journal, known) {
  let mine = journal
  let base = known
  let outcome = null
  let migrated = false

  if (!base) {
    const remote = await fetchJournal(supabase, userId)
    const decision = reconcile(journal, remote)
    outcome = decision.outcome
    // An account that could not be read is never written to.
    if (remote.state === 'unavailable' || remote.state === 'error') {
      return { ok: false, outcome, error: remote.error, known: null }
    }
    base = { record: remote.record, updatedAt: remote.updatedAt }
    if (!decision.push) {
      return { ok: true, outcome, error: null, known: { ...base, record: base.record ?? journal } }
    }
    mine = decision.push
    migrated = decision.migrated
  }

  for (let tries = 0; tries < MAX_TRIES; tries += 1) {
    const written = await pushJournal(supabase, userId, mine, {
      updatedAt: base.updatedAt,
      migrated,
    })
    if (written.ok) {
      return {
        ok: true,
        outcome,
        error: null,
        known: { record: mine, updatedAt: written.updatedAt },
      }
    }
    if (written.state === 'unmoved') await new Promise((done) => setTimeout(done, NEXT_SECOND_MS))
    else if (written.state !== 'conflict') {
      // The save may have landed with its answer lost, so the next one can recognise it. One
      // that carried another device's entries is left out: this browser has not seen them.
      const unsure = [...(known?.unsure ?? []), ...(mine === journal ? [mine] : [])].slice(
        -MAX_UNSURE
      )
      return { ok: false, outcome, error: written.error, known: known && { ...known, unsure } }
    }

    const remote = await fetchJournal(supabase, userId)
    if (remote.state !== 'read' && remote.state !== 'absent') {
      return { ok: false, outcome, error: remote.error, known }
    }
    const own = base.unsure?.some((sent) => sameRecord(sent, remote.record))
    if (!own) mine = rebaseJournal(base.record, mine, remote.record)
    base = { record: remote.record, updatedAt: remote.updatedAt }
    migrated = migrated && remote.state === 'absent'
    if (written.state === 'conflict' && sameRecord(mine, remote.record))
      return { ok: true, outcome, error: null, known: base }
  }
  return { ok: false, outcome, error: 'Another device kept saving at the same time.', known }
}
