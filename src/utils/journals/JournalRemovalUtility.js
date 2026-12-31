/**
 * A deleted trade or firm leaves a dated mark in `journal.removals`. A copy that merely lacks an
 * entry says nothing: only a mark deletes, so an old or emptied copy can neither drop nor revive.
 */

// Later than the mark it replaces, whatever this device's clock says.
function stamp(journal, id, kept) {
  const last = Date.parse(journal.removals?.[id]?.at ?? '') || 0
  const at = new Date(Math.max(Date.now(), last + 1)).toISOString()
  return { ...journal, removals: { ...journal.removals, [id]: { at, kept } } }
}

/** Marks an entry as deleted; the caller takes it out of its list. */
export function markRemoved(journal, id) {
  return stamp(journal, id, false)
}

/** Overrides an earlier deletion, for an undo. An entry that was never deleted needs no mark. */
export function markKept(journal, id) {
  return journal.removals?.[id] ? stamp(journal, id, true) : journal
}

/** Every mark from both sides; the later one wins. Undefined when there are none. */
export function mergeRemovals(mine, theirs) {
  const merged = { ...mine }
  for (const [id, mark] of Object.entries(theirs ?? {})) {
    if (!merged[id] || Date.parse(mark.at) >= Date.parse(merged[id].at)) merged[id] = mark
  }
  return Object.keys(merged).length > 0 ? merged : undefined
}

/** The entries of a list that no mark deletes. */
export function withoutRemoved(entries, removals) {
  return entries.filter((entry) => !removals?.[entry.id] || removals[entry.id].kept)
}

/** Swaps in a whole record: what it lacks is deleted, and what it holds is kept. */
export function replaceRecord(journal, record) {
  const entriesOf = (side) => [...side.trades, ...(side.settings?.firms ?? [])]
  const incoming = new Set(entriesOf(record).map((entry) => entry.id))
  let next = { ...record, removals: mergeRemovals(record.removals, journal.removals) }
  for (const { id } of entriesOf(journal)) if (!incoming.has(id)) next = markRemoved(next, id)
  for (const id of incoming) next = markKept(next, id)
  return next
}
