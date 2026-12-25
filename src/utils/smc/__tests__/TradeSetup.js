// A read that passes every gate, with numbers easy to check by hand: a 20-point move from 100
// to 120, a close at 105 and an ATR of 2, so the stop is 99.4 and it pays 15 against 5.6.
export function read(overrides = {}) {
  return {
    trend: 'up',
    bias: 'Bullish',
    bosInTrend: 1,
    atr: 2,
    lastClose: 105,
    lastEvent: { type: 'BOS Up', level: 110, index: 20, strength: 'Strong' },
    lastStrength: 'Strong',
    displayState: 'BOS Up',
    barsSinceEvent: 3,
    retestState: 'Retested',
    pullbackState: 'Healthy',
    pullbackPct: 50,
    swings: { lastHigh: 120, lastLow: 100 },
    leg: { origin: 100, extreme: 120 },
    retracementPct: 70,
    inOte: true,
    legInvalidated: false,
    oteZone: { from: 104.2, to: 107.6 },
    dealingRange: { high: 120, low: 100, positionPct: 25 },
    premiumDiscount: 'Discount',
    ...overrides,
  }
}

export const bar = (time, low, high) => ({ time, low, high, open: low, close: high })
