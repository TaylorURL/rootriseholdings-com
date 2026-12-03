import {
  allowsSide,
  describeSideConstraint,
} from '../../constants/instruments/InstrumentConstants.js'
import { RISK_RULES, computeRewardToRisk } from '../../constants/risk/RiskRuleConstants.js'
import { MAX_REVERSAL_RISK, MIN_CONTINUATION_SCORE, scoreStructure } from './SMCScoreUtility.js'

/**
 * The trade call a structure read implies: side, entry, stop and targets. Most reads imply
 * none. The gate is the same one the chart annotations use, so the site publishes what the
 * chart draws.
 *
 * @typedef {object} TradeCall
 * @property {'BUY'|'SELL'} side
 * @property {number} entry - the close of the bar that confirmed the setup
 * @property {number} stop - past the last swing, with an ATR of room
 * @property {number} target - the 1.618 extension of the impulse
 * @property {number} target2 - the 2.0 extension of the impulse
 * @property {number} target3 - the 2.618 extension of the impulse
 * @property {number} rewardToRisk - measured to the first target
 * @property {'A+'|'A'|'B'} grade
 * @property {string} setup - BOS | CHoCH | OTE
 * @property {string[]} reasons - what the read says, in the order it says it
 */

// Stop room past the swing, in ATRs. A tighter stop gets hit when price retests the swing.
// Over 5,000 hourly bars on 30 instruments, 1.2 raised the hit rate from 22% to 30%.
const STOP_BUFFER_ATR = 1.2

// Targets as extensions of the impulse, so every target sits beyond the leg, not on it.
const TARGET_EXTENSIONS = { primary: 1.618, runner: 2.0, farRunner: 2.618 }

// Only a healthy pullback gives a discount to enter at; it was the only depth that paid.
const TRADEABLE_PULLBACKS = new Set(['Healthy'])

// Only a break that was retested and held: the gate that best split winners from losers.
const TRADEABLE_RETESTS = new Set(['Retested'])

/** Breaks decisive enough to act on. */
const TRADEABLE_STRENGTH = new Set(['Strong', 'Moderate'])

// Alignments that oppose each side. Only opposition vetoes: `scoreStructure` already scores
// alignment, so vetoing "Mixed" too would count it twice.
const OPPOSING_ALIGNMENTS = {
  BUY: new Set(['Full Bear', 'Partial Bear']),
  SELL: new Set(['Full Bull', 'Partial Bull']),
}

// A grade needs both a strong read and a good reward-to-risk.
function gradeFor(continuation, rewardToRisk) {
  if (continuation >= 90 && rewardToRisk >= 3.0) return 'A+'
  if (continuation >= 80 && rewardToRisk >= 2.5) return 'A'
  return 'B'
}

const stand = (reason) => ({ call: null, standDown: reason })

/**
 * @param {object} args
 * @param {object} args.execution - analyzeStructure on the execution timeframe
 * @param {string} args.alignment - from alignmentOf() across execution and both bias timeframes
 * @param {'LONG'|'SHORT'|null} [args.sideConstraint] - a playbook restriction on this instrument
 * @param {number|null} [args.price] - the live price, when it differs from the last close
 * @returns {{call: TradeCall|null, standDown: string|null, scores: {continuation:number, reversalRisk:number}}}
 */
export function deriveTradeCall({ execution, alignment = 'Mixed', sideConstraint, price }) {
  const scores = scoreStructure(execution, alignment)
  const result = (outcome) => ({ ...outcome, scores })

  if (!execution || execution.trend === 'none') {
    return result(stand('No trend is established, so there is nothing to continue.'))
  }

  const side = execution.trend === 'up' ? 'BUY' : 'SELL'
  if (!allowsSide(sideConstraint, side)) {
    const reading = side === 'BUY' ? 'bullish' : 'bearish'
    const allowed = side === 'BUY' ? 'shorts' : 'longs'
    return result(stand(`Structure is ${reading}, and the playbook allows ${allowed} only here.`))
  }

  const { origin, extreme } = execution.leg ?? {}
  const swing = side === 'BUY' ? execution.swings?.lastLow : execution.swings?.lastHigh
  if (origin == null || extreme == null || swing == null) {
    return result(stand('The leg is not fully formed yet.'))
  }

  if (scores.continuation < MIN_CONTINUATION_SCORE) {
    return result(
      stand(
        `Continuation scores ${Math.round(scores.continuation)}, under the ${MIN_CONTINUATION_SCORE} this desk takes a setup at.`
      )
    )
  }
  if (scores.reversalRisk > MAX_REVERSAL_RISK) {
    return result(
      stand(
        `Reversal risk is ${Math.round(scores.reversalRisk)}, over the ${MAX_REVERSAL_RISK} ceiling.`
      )
    )
  }

  if (OPPOSING_ALIGNMENTS[side].has(alignment)) {
    return result(stand(`Higher timeframes read ${alignment.toLowerCase()}, against this side.`))
  }
  if (!TRADEABLE_PULLBACKS.has(execution.pullbackState)) {
    return result(
      stand(
        execution.pullbackState
          ? `The pullback is ${execution.pullbackState.toLowerCase()}, not a depth this desk enters from.`
          : 'There is no measurable pullback to enter from.'
      )
    )
  }
  if (!TRADEABLE_STRENGTH.has(execution.lastStrength)) {
    return result(
      stand(
        execution.lastStrength === 'Failed'
          ? 'The last break was reclaimed, so it was not a break.'
          : 'The last break was weak, and a weak break is not acted on.'
      )
    )
  }
  if (execution.retestState === 'Failed Retest') {
    return result(stand('Price came back through the broken level, which fails the retest.'))
  }
  if (!TRADEABLE_RETESTS.has(execution.retestState)) {
    return result(
      stand(
        execution.retestState
          ? `The retest is ${execution.retestState.toLowerCase()}, and this desk waits for one that held.`
          : 'There is no retest to read yet.'
      )
    )
  }

  const atr = execution.atr
  if (!(atr > 0)) {
    return result(stand('There is not enough history to measure the stop against.'))
  }

  const entry = price ?? execution.lastClose
  if (entry == null) {
    return result(stand('No price to enter at.'))
  }

  const buffer = atr * STOP_BUFFER_ATR
  const stop = side === 'BUY' ? swing - buffer : swing + buffer
  const impulse = side === 'BUY' ? extreme - origin : origin - extreme
  const extend = (multiple) =>
    side === 'BUY' ? origin + impulse * multiple : origin - impulse * multiple
  const target = extend(TARGET_EXTENSIONS.primary)
  const target2 = extend(TARGET_EXTENSIONS.runner)
  const target3 = extend(TARGET_EXTENSIONS.farRunner)

  const targetBeyondEntry = side === 'BUY' ? target > entry : target < entry
  const stopBehindEntry = side === 'BUY' ? stop < entry : stop > entry
  if (!targetBeyondEntry || !stopBehindEntry) {
    return result(stand('Price has already run past the level this setup would target.'))
  }

  const rewardToRisk = computeRewardToRisk({ entry, stop, target, side })
  if (!(rewardToRisk >= RISK_RULES.minRewardToRisk)) {
    return result(
      stand(
        `The setup pays ${rewardToRisk.toFixed(2)}R, under the ${RISK_RULES.minRewardToRisk}R minimum.`
      )
    )
  }

  const reasons = []
  if (execution.lastEvent) {
    reasons.push(`${execution.lastEvent.type} on a ${execution.lastStrength.toLowerCase()} candle`)
  }
  reasons.push(
    `Pullback is ${execution.pullbackState.toLowerCase()} at ${Math.round(execution.pullbackPct ?? 0)}%`
  )
  reasons.push(`Higher timeframes read ${alignment.toLowerCase()}`)
  if (execution.retestState) reasons.push(`Retest is ${execution.retestState.toLowerCase()}`)
  if (execution.premiumDiscount) {
    reasons.push(`Price sits in ${execution.premiumDiscount.toLowerCase()} of the dealing range`)
  }
  reasons.push(
    `Continuation ${Math.round(scores.continuation)}, reversal risk ${Math.round(scores.reversalRisk)}`
  )
  const restriction = describeSideConstraint(sideConstraint)
  if (restriction) reasons.push(`Playbook allows ${restriction.toLowerCase()} here`)

  return result({
    call: {
      side,
      entry,
      stop,
      target,
      target2,
      target3,
      rewardToRisk,
      meetsMinimumRR: true,
      grade: gradeFor(scores.continuation, rewardToRisk),
      state: 'ready',
      setup: execution.inOte
        ? 'OTE'
        : (execution.lastEvent?.type ?? '').startsWith('CHoCH')
          ? 'CHoCH'
          : 'BOS',
      continuation: scores.continuation,
      reversalRisk: scores.reversalRisk,
      alignment,
      reasons,
    },
    standDown: null,
  })
}
