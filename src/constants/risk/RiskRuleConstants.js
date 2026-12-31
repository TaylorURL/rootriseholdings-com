/**
 * JournalRuleUtility enforces these and every screen shows them, so a change here changes both.
 * Account limits block a trade; the setup minimum is recorded as a broken rule.
 */
export const RISK_RULES = {
  maxRiskPerTradePct: 1.0,
  dailyLossLimitPct: 0.5,
  minRewardToRisk: 2.0,
  maxConsecutiveLosses: 2,
  maxAPlusSetupsPerDay: 2,
}

export const RISK_RULES_DESCRIPTIONS = [
  {
    id: 'risk-per-trade',
    label: 'Max 1% risk per trade',
    detail: 'Position sizing capped so a full stop-out costs at most 1% of equity.',
  },
  {
    id: 'daily-loss-limit',
    label: '0.5% daily loss limit',
    detail: 'Once realized loss for the session reaches 0.5%, the desk is done.',
  },
  {
    id: 'min-rr',
    label: 'Minimum 1:2 reward-to-risk',
    detail:
      'Target at least 2R from entry. A ticket below it logs with the departure marked against it.',
  },
  {
    id: 'consecutive-loss-stop',
    label: 'Hard stop after 2 consecutive losses',
    detail: 'Two losers in a row closes the trading day.',
  },
  {
    id: 'aplus-cap',
    label: 'Cap of 2 "A+" setups per day',
    detail: 'Even when the tape is firing, no more than two A+ executions to avoid overtrading.',
  },
]

export const SETUP_TYPES = [
  {
    id: 'BOS',
    label: 'BOS',
    longLabel: 'Break of Structure',
    detail: 'Trend-continuation break of the most recent swing high (uptrend) or low (downtrend).',
  },
  {
    id: 'CHoCH',
    label: 'CHoCH',
    longLabel: 'Change of Character',
    detail: 'The first counter-trend structure break, and the earliest tell of a reversal.',
  },
  {
    id: 'OTE',
    label: 'OTE',
    longLabel: 'Optimal Trade Entry',
    detail: 'Pullback into the 62–79% retracement zone of the prior leg for the cleanest R:R.',
  },
]

// Each setup code with its full name, so screens can spell out BOS, CHoCH and OTE on hover.
export const SETUP_NAMES = Object.fromEntries(
  SETUP_TYPES.map((entry) => [entry.id, entry.longLabel])
)

/**
 * Central Time minutes; Asia wraps past midnight. Order matters: London comes first so it wins
 * the 02:00-03:00 overlap, which the desk trades as the London open.
 */
export const SESSIONS = [
  {
    id: 'New York AM',
    label: 'New York AM',
    window: '07:00 – 10:00 CT',
    startMinCT: 7 * 60,
    endMinCT: 10 * 60,
  },
  {
    id: 'New York PM',
    label: 'New York PM',
    window: '13:30 – 16:00 CT',
    startMinCT: 13 * 60 + 30,
    endMinCT: 16 * 60,
  },
  {
    id: 'London',
    label: 'London',
    window: '02:00 – 05:00 CT',
    startMinCT: 2 * 60,
    endMinCT: 5 * 60,
  },
  { id: 'Asia', label: 'Asia', window: '18:00 – 03:00 CT', startMinCT: 18 * 60, endMinCT: 3 * 60 },
]
