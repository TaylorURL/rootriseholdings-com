import test from 'node:test'
import assert from 'node:assert/strict'
import { deriveTradeCall } from '../SMCSignalUtility.js'
import { alignmentOf, scoreStructure } from '../SMCScoreUtility.js'
import { read } from './TradeSetup.js'

/** The mirror of read(), for the short side. */
function shortRead(overrides = {}) {
  return read({
    trend: 'down',
    bias: 'Bearish',
    lastClose: 115,
    lastEvent: { type: 'BOS Down', level: 110, index: 20, strength: 'Strong' },
    displayState: 'BOS Down',
    swings: { lastHigh: 120, lastLow: 100 },
    leg: { origin: 120, extreme: 100 },
    dealingRange: { high: 120, low: 100, positionPct: 75 },
    premiumDiscount: 'Premium',
    ...overrides,
  })
}

const long = (overrides, args = {}) =>
  deriveTradeCall({ execution: read(overrides), alignment: 'Full Bull', ...args })

const short = (overrides, args = {}) =>
  deriveTradeCall({ execution: shortRead(overrides), alignment: 'Full Bear', ...args })

test('a long enters at the close with the stop an ATR past the swing', () => {
  const { call } = long()
  assert.equal(call.side, 'BUY')
  assert.equal(call.entry, 105)
  assert.ok(Math.abs(call.stop - 97.6) < 1e-9, 'stop is the swing low less 1.2 ATR')
  assert.ok(Math.abs(call.target - (100 + 20 * 1.618)) < 1e-9, 'target is the 1.618 extension')
  assert.ok(Math.abs(call.rewardToRisk - 27.36 / 7.4) < 1e-9)
})

test('a long carries the two runner targets beyond its own', () => {
  const { call } = long()
  assert.equal(call.target2, 140)
  assert.ok(Math.abs(call.target3 - (100 + 20 * 2.618)) < 1e-9)
  assert.ok(call.target2 > call.target && call.target3 > call.target2)
})

test('a short mirrors the long, with the stop above the swing high', () => {
  const { call } = short()
  assert.equal(call.side, 'SELL')
  assert.equal(call.entry, 115)
  assert.ok(Math.abs(call.stop - 122.4) < 1e-9)
  assert.ok(Math.abs(call.target - (120 - 20 * 1.618)) < 1e-9)
})

test('a setup under the minimum reward-to-risk is refused, not published', () => {
  // A close at 115 leaves 5 to the target against 15.6 of risk.
  const { call, standDown } = long({ lastClose: 115 })
  assert.equal(call, null)
  assert.match(standDown, /minimum/i)
})

test('a weak or reclaimed break is refused', () => {
  assert.equal(long({ lastStrength: 'Weak' }).call, null)
  assert.equal(long({ lastStrength: 'Failed' }).call, null)
  assert.match(long({ lastStrength: 'Failed' }).standDown, /reclaimed/i)
})

test('a pullback outside the tradeable depths is refused', () => {
  assert.equal(long({ pullbackState: 'Deep' }).call, null)
  assert.equal(long({ pullbackState: 'Invalidated' }).call, null)
  assert.equal(long({ pullbackState: 'None' }).call, null)
  // A shallow pullback gives no discount, so the stop sits a whole leg away.
  assert.equal(long({ pullbackState: 'Shallow', pullbackPct: 20 }).call, null)
  assert.ok(long({ pullbackState: 'Healthy' }).call)
})

test('a break that was never retested is refused', () => {
  assert.equal(long({ retestState: 'No Return' }).call, null)
  assert.equal(long({ retestState: 'Pending' }).call, null)
  assert.match(long({ retestState: 'Pending' }).standDown, /waits for one that held/i)
  assert.ok(long({ retestState: 'Retested' }).call)
})

test('a failed retest is refused', () => {
  const { call, standDown } = long({ retestState: 'Failed Retest' })
  assert.equal(call, null)
  assert.match(standDown, /retest/i)
})

test('higher timeframes that oppose the side refuse the call', () => {
  assert.equal(deriveTradeCall({ execution: read(), alignment: 'Full Bear' }).call, null)
  assert.match(
    deriveTradeCall({ execution: read(), alignment: 'Partial Bear' }).standDown,
    /against this side/i
  )
  assert.ok(deriveTradeCall({ execution: read(), alignment: 'Partial Bull' }).call)
})

test('higher timeframes that merely disagree with each other do not refuse the call', () => {
  // "Mixed" means the three timeframes have no two-thirds majority. The score already
  // counts it, so a read scoring 100 against 5 must still publish.
  const { call, scores, standDown } = deriveTradeCall({ execution: read(), alignment: 'Mixed' })
  assert.ok(call, standDown ?? 'a mixed read is not an opposed one')
  assert.equal(scores.continuation, 100)
  assert.equal(scores.reversalRisk, 5)
  assert.equal(call.side, 'BUY')
})

test('a mixed read still has to clear the floor on its own merits', () => {
  // The same alignment on a read below the score floor is still refused, for the score.
  const { call, standDown } = deriveTradeCall({
    execution: read({
      bias: 'Neutral',
      displayState: 'Range',
      lastStrength: 'Moderate',
      pullbackState: 'Shallow',
      retestState: 'Pending',
      premiumDiscount: 'Premium',
    }),
    alignment: 'Mixed',
  })
  assert.equal(call, null)
  assert.match(standDown, /continuation/i)
})

test('a continuation score under the floor refuses the call', () => {
  // Each part passes on its own, but together they score too low.
  const { call, standDown } = deriveTradeCall({
    execution: read({
      bias: 'Neutral',
      displayState: 'Range',
      lastStrength: 'Moderate',
      pullbackState: 'Shallow',
      retestState: 'Pending',
      premiumDiscount: 'Premium',
    }),
    alignment: 'Partial Bull',
  })
  assert.equal(call, null)
  assert.match(standDown, /continuation/i)
})

test('reversal risk exactly at the ceiling is still allowed', () => {
  const { call, scores } = long({ displayState: 'Range', premiumDiscount: 'Premium' })
  assert.equal(scores.reversalRisk, 30)
  assert.ok(call, 'the ceiling is inclusive, as the indicator has it')
})

test('the scores are reported whether or not a call comes out of them', () => {
  const refused = long({ lastStrength: 'Failed' })
  assert.equal(refused.call, null)
  assert.ok(refused.scores.reversalRisk >= 25, 'a failed break carries its risk into the report')
})

test('no trend stands down', () => {
  assert.equal(long({ trend: 'none' }).call, null)
})

test('a shorts-only instrument stands down rather than calling a long', () => {
  const { call, standDown } = long({}, { sideConstraint: 'SHORT' })
  assert.equal(call, null)
  assert.match(standDown, /shorts only/i)
})

test('a shorts-only instrument still calls the short', () => {
  assert.equal(short({}, { sideConstraint: 'SHORT' }).call.side, 'SELL')
})

test('the grade needs both the score and the reward', () => {
  // Continuation 100 paying 3.70 is A+; entering 30 points later pays 2.70, which is an A.
  assert.equal(long().call.grade, 'A+')
  assert.equal(long({ lastClose: 107 }).call.grade, 'A')
})

test('alignment is a three-way vote', () => {
  assert.equal(alignmentOf(['Bullish', 'Bullish', 'Bullish']), 'Full Bull')
  assert.equal(alignmentOf(['Bearish', 'Bearish', 'Bearish']), 'Full Bear')
  assert.equal(alignmentOf(['Bullish', 'Bullish', 'Neutral']), 'Partial Bull')
  assert.equal(alignmentOf(['Bullish', 'Bullish', 'Bearish']), 'Mixed')
  assert.equal(alignmentOf(['Bullish', 'Neutral', 'Bearish']), 'Mixed')
})

test('the scores are capped at 100', () => {
  const scores = scoreStructure(read(), 'Full Bull')
  assert.equal(scores.continuation, 100)
  assert.ok(scores.reversalRisk <= 100)
})
