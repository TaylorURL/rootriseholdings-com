/**
 * @param {object} args
 * @param {number} args.entry
 * @param {number} args.stop
 * @param {number} args.target
 * @param {'BUY'|'SELL'} args.side
 */
export function computeRewardToRisk({ entry, stop, target, side }) {
  const isLong = side === 'BUY'
  const risk = isLong ? entry - stop : stop - entry
  const reward = isLong ? target - entry : entry - target
  if (risk <= 0) return 0
  return reward / risk
}

// R earned on a closed trade: +2.0R is twice the planned risk made; -1.0R is a full stop-out.
export function computeRealisedR({ entry, stop, exit, side }) {
  const isLong = side === 'BUY'
  const risk = isLong ? entry - stop : stop - entry
  if (risk <= 0) return 0
  const move = isLong ? exit - entry : entry - exit
  return move / risk
}

/**
 * Average R per trade: (winRate × avgWin_R) − (lossRate × avgLoss_R), with avgLoss_R positive.
 *
 * @param {{realisedR:number}[]} closedTrades
 */
export function expectancyInR(closedTrades) {
  if (!closedTrades.length) return { winRate: 0, avgWin: 0, avgLoss: 0, expectancy: 0, lossRate: 0 }
  const wins = closedTrades.filter((trade) => trade.realisedR > 0)
  const losses = closedTrades.filter((trade) => trade.realisedR <= 0)
  const winRate = wins.length / closedTrades.length
  const lossRate = losses.length / closedTrades.length
  const avgWin = wins.length
    ? wins.reduce((sum, trade) => sum + trade.realisedR, 0) / wins.length
    : 0
  const avgLoss = losses.length
    ? Math.abs(losses.reduce((sum, trade) => sum + trade.realisedR, 0) / losses.length)
    : 0
  const expectancy = winRate * avgWin - lossRate * avgLoss
  return { winRate, lossRate, avgWin, avgLoss, expectancy }
}
