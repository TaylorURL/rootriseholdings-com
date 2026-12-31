import { rebaseJournal } from '../../utils/journals/JournalMergeUtility.js'

/**
 * The journal in browser storage as one versioned record. Storage is a parameter (localStorage
 * by default), so tests can pass a plain object.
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
 * Null when this version cannot read it. Missing fields are filled from the empty journal, so a
 * record written before a field existed still loads.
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
    ...(parsed.removals ? { removals: parsed.removals } : {}),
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
 * Another tab may have saved since this one last did, so its changes are carried over before the
 * write instead of being overwritten.
 *
 * @param {object} journal
 * @param {Storage | null} [storage]
 * @param {object | null} [base] - what this tab last read or saved
 * @returns {object | null} the journal now in storage, or null when it could not be written
 */
export function saveJournal(journal, storage = defaultStorage(), base = null) {
  if (!storage) return null
  try {
    let kept = journal
    const raw = base ? storage.getItem(STORAGE_KEY) : null
    const stored = raw ? parseJournal(raw) : null
    if (stored) kept = rebaseJournal(base, journal, stored)
    storage.setItem(STORAGE_KEY, JSON.stringify(kept))
    return kept
  } catch {
    // Storage full or private mode: the in-memory copy still drives the screen.
    return null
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
