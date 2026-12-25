export function signal(overrides = {}) {
  return {
    id: 'S1',
    symbol: 'XAUUSD',
    timeframe: '1H',
    side: 'BUY',
    entry: 4650.123,
    stop: 4640.4,
    target: 4680.9,
    rewardToRisk: 3.1,
    grade: 'A+',
    setup: 'BOS',
    reasons: ['Break of structure up on the 4H', 'Retest held'],
    ...overrides,
  }
}
