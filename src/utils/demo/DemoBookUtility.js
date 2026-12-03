import { RISK_RULES } from '../../constants/risk/RiskRuleConstants.js'
import { ctDateKey } from '../time/DeskTimeUtility.js'

/**
 * The demo book: the published record turned into an account balance. It only does math on
 * the record as the sweep wrote it; it cannot add, drop or change a trade.
 * Each trade risks the desk's fixed share of the balance when it opened, so the book compounds
 * and the order of results changes the ending balance, as in a real account.
 */

// Fixed in code, not in a table: changing it redraws the whole curve, so it should be a commit.
export const DEMO_BOOK = Object.freeze({
  /** What the book opened with. */
  startingEquity: 50_000,
  /** Share of the standing balance risked per trade, as a fraction. */
  riskPerTrade: RISK_RULES.maxRiskPerTradePct / 100,
})

/** Statuses the tape has answered with a fill and an outcome. */
const TRADED = new Set(['target', 'stop'])

// An expired call never filled, so it stays off the curve, but it is still counted.
const isTraded = (signal) => TRADED.has(signal.status)

/**
 * Walks the settled record in the order calls settled (the order the balance moved) and
 * returns the book.
 *
 * @param {object[]} signals - the record, in any order
 * @param {object} [config] - {@link DEMO_BOOK}
 * @returns {object} the book: balance, curve, closed trades, open risk and stats
 */
export function buildDemoBook(signals, config = DEMO_BOOK) {
  const { startingEquity, riskPerTrade } = config
  const settled = (signals ?? [])
    .filter(isTraded)
    .filter((signal) => signal.resolvedAt != null)
    .sort((a, b) => a.resolvedAt - b.resolvedAt)

  let equity = startingEquity
  let peak = startingEquity
  let maxDrawdown = 0
  let maxDrawdownPct = 0
  const closed = []

  for (const signal of settled) {
    // Risk is sized from the balance before this trade settled, so a trade cannot pay for itself.
    const risk = equity * riskPerTrade
    const realisedR = signal.realisedR ?? 0
    const pnl = risk * realisedR
    equity += pnl
    peak = Math.max(peak, equity)
    const drawdown = peak - equity
    if (drawdown > maxDrawdown) {
      maxDrawdown = drawdown
      maxDrawdownPct = peak > 0 ? (drawdown / peak) * 100 : 0
    }
    closed.push({
      ...signal,
      risk,
      pnl,
      equityAfter: equity,
    })
  }

  // Filled, unsettled positions show the risk they carry, not a running profit: the record
  // holds no live price.
  const open = (signals ?? [])
    .filter((signal) => signal.status === 'filled')
    .sort((a, b) => (b.filledAt ?? 0) - (a.filledAt ?? 0))
    .map((signal) => ({ ...signal, risk: equity * riskPerTrade }))

  const wins = closed.filter((trade) => (trade.realisedR ?? 0) > 0)
  const losses = closed.filter((trade) => (trade.realisedR ?? 0) < 0)
  const grossWin = wins.reduce((sum, trade) => sum + trade.pnl, 0)
  const grossLoss = Math.abs(losses.reduce((sum, trade) => sum + trade.pnl, 0))
  const totalR = closed.reduce((sum, trade) => sum + (trade.realisedR ?? 0), 0)

  return {
    startingEquity,
    riskPerTrade,
    equity,
    closed,
    open,
    curve: curveFrom(closed, startingEquity),
    stats: {
      trades: closed.length,
      wins: wins.length,
      losses: losses.length,
      winRate: closed.length ? wins.length / closed.length : null,
      totalR,
      averageR: closed.length ? totalR / closed.length : null,
      netPnl: equity - startingEquity,
      returnPct: startingEquity > 0 ? ((equity - startingEquity) / startingEquity) * 100 : 0,
      profitFactor: grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : null,
      maxDrawdown,
      maxDrawdownPct,
      peak,
      // Counted from the whole record, so the share of calls that never filled shows.
      published: (signals ?? []).length,
      expired: (signals ?? []).filter((signal) => signal.status === 'expired').length,
      openCount: open.length,
    },
  }
}

/**
 * The curve, one point per CT day the book moved. The first point is the starting balance,
 * labelled as the open instead of a date.
 *
 * @param {object[]} closed - closed trades, oldest first
 * @param {number} startingEquity
 * @returns {Array<{date:string, equity:number}>}
 */
function curveFrom(closed, startingEquity) {
  const byDay = new Map()
  for (const trade of closed) {
    byDay.set(ctDateKey(trade.resolvedAt), trade.equityAfter)
  }
  return [
    { date: 'Open', equity: startingEquity },
    ...[...byDay.entries()].map(([date, equity]) => ({ date, equity: +equity.toFixed(2) })),
  ]
}
