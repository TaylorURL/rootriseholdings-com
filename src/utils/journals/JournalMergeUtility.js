/**
 * Merges the journal in this browser with the one on the account, so nothing either side
 * holds is lost. Items with an identity (trades, firms, day plans) are joined by that identity;
 * plain values take the account's copy, since every other device reads it.
 */

/**
 * Picks one of two copies of the same trade (the browser's first, then the account's).
 * A closed copy wins over an open one; between two closed copies the later stamp wins.
 *
 * @returns {object}
 */
function richerTrade(mine, theirs) {
  const mineClosed = mine.status === 'closed'
  const theirsClosed = theirs.status === 'closed'
  if (mineClosed !== theirsClosed) return mineClosed ? mine : theirs
  if (mineClosed && theirsClosed) {
    return new Date(theirs.closedAt ?? 0) >= new Date(mine.closedAt ?? 0) ? theirs : mine
  }
  return theirs
}

// Every trade from both sides, in opening order, the order the rest of the journal uses.
function mergeTrades(mine, theirs) {
  const byId = new Map()
  for (const trade of mine) byId.set(trade.id, trade)
  for (const trade of theirs) {
    const held = byId.get(trade.id)
    byId.set(trade.id, held ? richerTrade(held, trade) : trade)
  }
  return [...byId.values()].sort((a, b) => new Date(a.openedAt) - new Date(b.openedAt))
}

// Every firm from both sides; on a tie the account's copy wins.
function mergeFirms(mine, theirs) {
  const byId = new Map()
  for (const firm of mine) byId.set(firm.id, firm)
  for (const firm of theirs) byId.set(firm.id, firm)
  return [...byId.values()]
}

// Every day plan from both sides; on a shared date the later `updatedAt` wins, and an
// unstamped plan counts as older.
function mergePlans(mine, theirs) {
  const merged = { ...mine }
  for (const [dateKey, plan] of Object.entries(theirs ?? {})) {
    const held = merged[dateKey]
    if (!held) {
      merged[dateKey] = plan
      continue
    }
    merged[dateKey] = new Date(plan?.updatedAt ?? 0) >= new Date(held?.updatedAt ?? 0) ? plan : held
  }
  return merged
}

// The selected firm: the account's choice, then the browser's, if it still exists;
// otherwise the first firm.
function mergeActiveFirmId(mine, theirs, firms) {
  const exists = (id) => id != null && firms.some((firm) => firm.id === id)
  if (exists(theirs)) return theirs
  if (exists(mine)) return mine
  return firms[0]?.id ?? null
}

/**
 * The browser's journal and the account's (in that order), merged into one. Equity and point
 * values take the account's value unless it is null, so an unset device cannot blank it.
 *
 * @returns {object} a journal in the same shape as either input
 */
export function mergeJournals(mine, theirs) {
  if (!theirs) return mine
  if (!mine) return theirs

  const firms = mergeFirms(mine.settings?.firms ?? [], theirs.settings?.firms ?? [])

  return {
    ...theirs,
    version: theirs.version ?? mine.version,
    trades: mergeTrades(mine.trades ?? [], theirs.trades ?? []),
    settings: {
      ...mine.settings,
      ...theirs.settings,
      startingEquity: theirs.settings?.startingEquity ?? mine.settings?.startingEquity ?? null,
      pointValues: {
        ...(mine.settings?.pointValues ?? {}),
        ...(theirs.settings?.pointValues ?? {}),
      },
      firms,
      activeFirmId: mergeActiveFirmId(
        mine.settings?.activeFirmId,
        theirs.settings?.activeFirmId,
        firms
      ),
    },
    plans: mergePlans(mine.plans ?? {}, theirs.plans ?? {}),
  }
}

/**
 * Compares two records by content, ignoring key order, so an unchanged merge is not
 * written back on every load.
 *
 * @param {unknown} a
 * @param {unknown} b
 * @returns {boolean}
 */
export function sameRecord(a, b) {
  return stable(a) === stable(b)
}

function stable(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  const keys = Object.keys(value).sort()
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
}

/**
 * Decides what to do with the two copies without touching either store.
 * An unreachable or not-yet-ready account changes nothing, so a network blip never looks
 * like a wiped journal.
 *
 * @param {object} local - the journal this browser holds
 * @param {{state:string, record:object|null}} remote - what fetchJournal returned
 * @returns {{adopt:object|null, push:object|null, migrated:boolean, outcome:string}}
 *   `adopt` is the record the app should now hold, or null to keep what it has;
 *   `push` is the record to write to the account, or null to write nothing
 */
export function reconcile(local, remote) {
  if (!remote || remote.state === 'unavailable' || remote.state === 'error') {
    return { adopt: null, push: null, migrated: false, outcome: remote?.state ?? 'error' }
  }

  if (remote.state === 'absent') {
    // An account with no journal yet: this browser's journal becomes the record.
    if (!hasContent(local)) {
      return { adopt: null, push: null, migrated: false, outcome: 'nothing-to-carry' }
    }
    return { adopt: local, push: local, migrated: true, outcome: 'migrated' }
  }

  // A new device on an existing account: take the record and write nothing back.
  if (!hasContent(local)) {
    return { adopt: remote.record, push: null, migrated: false, outcome: 'adopted' }
  }

  const merged = mergeJournals(local, remote.record)
  if (sameRecord(merged, remote.record)) {
    return { adopt: merged, push: null, migrated: false, outcome: 'in-sync' }
  }
  return { adopt: merged, push: merged, migrated: false, outcome: 'merged' }
}

/**
 * True when a journal holds something a person entered (a trade, equity, firm, point
 * value or plan). An empty record from just loading the page does not count.
 *
 * @param {object} journal
 * @returns {boolean}
 */
export function hasContent(journal) {
  if (!journal) return false
  if ((journal.trades ?? []).length > 0) return true
  if (Object.keys(journal.plans ?? {}).length > 0) return true
  const settings = journal.settings ?? {}
  if (settings.startingEquity != null) return true
  if ((settings.firms ?? []).length > 0) return true
  if (Object.keys(settings.pointValues ?? {}).length > 0) return true
  return false
}
