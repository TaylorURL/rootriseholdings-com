import { INSTRUMENT_META } from '../../constants/instruments/InstrumentConstants.js'

/**
 * The one place a side restriction is checked. The engine, journal validator, trade form,
 * narrator and markets badge all ask here, so long and short limits behave the same.
 *
 * @param {'LONG'|'SHORT'|null|undefined} constraint
 * @param {'BUY'|'SELL'} side
 * @returns {boolean} whether the playbook allows that side on this instrument
 */
export function allowsSide(constraint, side) {
  if (constraint === 'SHORT') return side === 'SELL'
  if (constraint === 'LONG') return side === 'BUY'
  return true
}

/**
 * A side restriction in the words every surface says it in.
 *
 * @param {'LONG'|'SHORT'|null|undefined} constraint
 * @returns {string|null} null where the instrument may be traded either way
 */
export function describeSideConstraint(constraint) {
  if (constraint === 'SHORT') return 'Shorts only'
  if (constraint === 'LONG') return 'Longs only'
  return null
}

export function decimalsForInstrument(symbol) {
  const meta = INSTRUMENT_META[symbol]
  if (!meta) return 2
  const { tickSize } = meta
  if (tickSize >= 1) return 1
  if (tickSize >= 0.1) return 1
  if (tickSize >= 0.01) return 2
  if (tickSize >= 0.001) return 3
  if (tickSize >= 0.0001) return 4
  return 5
}
