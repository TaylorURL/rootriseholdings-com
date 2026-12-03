// Converts between table rows and the engine's signals. The server writes and the browser
// reads, so both use this one mapping.

const ms = (value) => (value == null ? null : new Date(value).getTime())
const iso = (value) => (value == null ? null : new Date(value).toISOString())

/** @param {object} row @returns {object} a signal as the engine describes one */
export function fromRow(row) {
  return {
    id: row.id,
    fingerprint: row.fingerprint,
    symbol: row.symbol,
    timeframe: row.timeframe,
    side: row.side,
    entry: row.entry,
    stop: row.stop,
    target: row.target,
    target2: row.target2,
    target3: row.target3,
    rewardToRisk: row.reward_to_risk,
    grade: row.grade,
    setup: row.setup,
    continuation: row.continuation,
    reversalRisk: row.reversal_risk,
    alignment: row.alignment,
    reasons: Array.isArray(row.reasons) ? row.reasons : [],
    emittedAt: ms(row.emitted_at),
    venue: row.venue,
    priceAtEmit: row.price_at_emit,
    status: row.status,
    filledAt: ms(row.filled_at),
    resolvedAt: ms(row.resolved_at),
    realisedR: row.realised_r,
    // When the server delivered this call; the browser uses it to avoid notifying twice.
    notifiedAt: ms(row.notified_at),
  }
}

/**
 * A signal as a table row. The id is left off (the engine's ids restart every process, so the
 * database makes its own), and so is `notified_at`, since saving a call is not delivering it.
 *
 * @param {object} signal
 * @returns {object} a row ready to insert
 */
export function toRow(signal) {
  return {
    fingerprint: signal.fingerprint,
    symbol: signal.symbol,
    timeframe: signal.timeframe,
    side: signal.side,
    entry: signal.entry,
    stop: signal.stop,
    target: signal.target,
    target2: signal.target2 ?? null,
    target3: signal.target3 ?? null,
    reward_to_risk: signal.rewardToRisk,
    grade: signal.grade,
    setup: signal.setup,
    continuation: signal.continuation ?? null,
    reversal_risk: signal.reversalRisk ?? null,
    alignment: signal.alignment ?? null,
    reasons: signal.reasons ?? [],
    emitted_at: iso(signal.emittedAt),
    venue: signal.venue ?? null,
    price_at_emit: signal.priceAtEmit ?? null,
    status: signal.status,
    filled_at: iso(signal.filledAt),
    resolved_at: iso(signal.resolvedAt),
    realised_r: signal.realisedR ?? null,
  }
}
