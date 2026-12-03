/**
 * Saves the journal in browser storage as one versioned record (trades, settings, day plans).
 * Every change goes through {@link saveJournal}. Storage is a parameter (localStorage by
 * default), so tests can pass a plain object.
 */
const STORAGE_KEY = 'rr.journal.v1'
const VERSION = 1

// One untouched copy of this browser's journal, written before the first sync, so a bad
// merge can be undone.
const BACKUP_KEY = 'rr.journal.v1.pre-sync'

export function emptyJournal() {
  return {
    version: VERSION,
    trades: [],
    settings: {
      startingEquity: null,
      pointValues: {},
      firms: [],
      activeFirmId: null,
    },
    plans: {},
  }
}

function defaultStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

/**
 * A parsed record in the shape this version holds, or null when it is not a
 * journal this version can read. Missing settings and plans are filled from
 * the empty journal, so a record written before a field existed still loads.
 *
 * @param {unknown} parsed
 * @returns {object | null}
 */
function normalizeJournal(parsed) {
  if (parsed?.version !== VERSION || !Array.isArray(parsed.trades)) return null
  const base = emptyJournal()
  return {
    ...base,
    version: VERSION,
    trades: parsed.trades,
    settings: { ...base.settings, ...(parsed.settings ?? {}) },
    plans: parsed.plans ?? {},
  }
}

/**
 * @param {Storage | null} [storage]
 * @returns {object} the persisted journal, or a fresh one when absent/corrupt
 */
export function loadJournal(storage = defaultStorage()) {
  if (!storage) return emptyJournal()
  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (!raw) return emptyJournal()
    return normalizeJournal(JSON.parse(raw)) ?? emptyJournal()
  } catch {
    return emptyJournal()
  }
}

/**
 * The journal as a file to download. It is the stored shape with a timestamp, so restoring
 * it gives back exactly what was saved. It is the one copy that lives outside this app.
 *
 * @param {object} journal
 * @param {Date} [now]
 * @returns {string} JSON text
 */
export function serializeJournal(journal, now = new Date()) {
  return JSON.stringify({ ...journal, exportedAt: now.toISOString() }, null, 2)
}

/**
 * Reads a journal back from a file's text.
 *
 * @param {string} text
 * @returns {object | null} the journal, or null when the text is not one this
 *   version can hold
 */
export function parseJournal(text) {
  try {
    return normalizeJournal(JSON.parse(text))
  } catch {
    return null
  }
}

/**
 * @param {object} journal
 * @param {Storage | null} [storage]
 */
export function saveJournal(journal, storage = defaultStorage()) {
  if (!storage) return
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(journal))
  } catch {
    // Storage full or private mode: the in-memory copy still drives the screen.
  }
}

/**
 * Saves one copy of what this browser held, once, before the first sync. Never overwritten,
 * since a later copy would already include merged data.
 *
 * @param {object} journal
 * @param {Storage | null} [storage]
 * @returns {boolean} whether this call is what wrote it
 */
export function backupJournalOnce(journal, storage = defaultStorage()) {
  if (!storage) return false
  try {
    if (storage.getItem(BACKUP_KEY)) return false
    storage.setItem(
      BACKUP_KEY,
      JSON.stringify({ ...journal, backedUpAt: new Date().toISOString() })
    )
    return true
  } catch {
    // Without the backup the sync still runs; the account copy is the lasting one.
    return false
  }
}

/**
 * The pre-sync copy, showing what this browser held before the account's record arrived.
 *
 * @param {Storage | null} [storage]
 * @returns {object | null}
 */
export function loadBackupJournal(storage = defaultStorage()) {
  if (!storage) return null
  try {
    const raw = storage.getItem(BACKUP_KEY)
    if (!raw) return null
    return normalizeJournal(JSON.parse(raw))
  } catch {
    return null
  }
}

/** Current equity = configured starting equity plus all realized P&L. */
export function currentEquity(journal) {
  const base = journal.settings.startingEquity
  if (base == null) return null
  const realized = journal.trades.reduce(
    (sum, trade) => sum + (trade.status === 'closed' ? (trade.pnl ?? 0) : 0),
    0
  )
  return base + realized
}
