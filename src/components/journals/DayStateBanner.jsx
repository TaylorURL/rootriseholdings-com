import { OctagonAlert, ShieldCheck } from 'lucide-react'
import { RULE_LABEL } from '../../constants/ui/TextStyleConstants'
import { RISK_RULES } from '../../constants/risk/RiskRuleConstants'
import { cn } from '../../utils/styles/ClassNameUtility'
import { formatCurrency } from '../../utils/formatting/FormatUtility'
import { useJournal } from '../../context/journals/JournalContext'

// One rule check: its label and the number that decides it, with the number larger.
function Gate({ label, value, title, tone }) {
  return (
    <span className="inline-flex items-baseline gap-1.5" title={title}>
      <span className={RULE_LABEL}>{label}</span>
      <span className={cn('text-sm font-semibold tabular-nums text-text', tone)}>{value}</span>
    </span>
  )
}

/**
 * Whether the desk may trade today. An open day takes one line: the state and the budgets left.
 * A locked day shows the full banner with the exact reasons.
 */
export default function DayStateBanner() {
  const { dayState, equity } = useJournal()

  if (dayState.locked) {
    return (
      <div
        className="border-danger/50 rounded-card border bg-[var(--ds-danger-soft)] p-4"
        role="alert"
      >
        <div className="flex items-center gap-2.5">
          <OctagonAlert className="h-5 w-5 shrink-0 text-danger" aria-hidden="true" />
          <p className="text-sm font-semibold text-text">Desk closed for the day</p>
        </div>
        <ul className="mt-2 space-y-1 pl-8">
          {dayState.lockouts.map((lockout) => (
            <li key={lockout.id} className="text-sm text-text-muted">
              <span className="font-medium text-text">{lockout.label}.</span> {lockout.detail}
            </li>
          ))}
        </ul>
        <p className="mt-2 pl-8 text-xs text-text-faint">
          New entries unlock at the next CT trading day.
        </p>
      </div>
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-card bg-surface px-4 py-2.5 shadow-[var(--ds-raise)]">
      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-text">
        <ShieldCheck className="h-4 w-4 text-positive" aria-hidden="true" />
        Desk open
      </span>
      <span className="h-4 w-px shrink-0 bg-border" aria-hidden="true" />
      <Gate
        label="Loss Budget"
        value={`${dayState.dailyLossBudgetLeftPct.toFixed(2)}%`}
        title={`Realized loss left before the ${RISK_RULES.dailyLossLimitPct}% daily stop closes the desk`}
        tone={
          dayState.dailyLossBudgetLeftPct < RISK_RULES.dailyLossLimitPct / 2
            ? 'text-warning'
            : undefined
        }
      />
      <Gate
        label="A+ Left"
        value={`${dayState.aPlusLeft}/${RISK_RULES.maxAPlusSetupsPerDay}`}
        title={`A+ setups still allowed today, of ${RISK_RULES.maxAPlusSetupsPerDay}`}
        tone={dayState.aPlusCapHit ? 'text-warning' : undefined}
      />
      <Gate
        label="Loss Streak"
        value={`${dayState.consecutiveLosses}/${RISK_RULES.maxConsecutiveLosses}`}
        title={`Consecutive losses, of the ${RISK_RULES.maxConsecutiveLosses} that close the day`}
        tone={dayState.consecutiveLosses >= 1 ? 'text-warning' : undefined}
      />
      {/* What 1R is worth in dollars, shown on the line (phones have no hover) and taken from
          the same rule as the percentage, so the two always agree. */}
      {equity != null && (
        <span className="ml-auto inline-flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
          <span className={RULE_LABEL}>Equity</span>
          <span className="text-sm tabular-nums text-text-muted">{formatCurrency(equity)}</span>
          <span className="text-xs text-text-muted">
            1R at {RISK_RULES.maxRiskPerTradePct}% is{' '}
            {formatCurrency((equity * RISK_RULES.maxRiskPerTradePct) / 100)}
          </span>
        </span>
      )}
    </div>
  )
}
