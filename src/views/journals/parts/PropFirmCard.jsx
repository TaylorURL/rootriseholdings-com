import { Award, CalendarClock, OctagonAlert, Target, TrendingDown } from 'lucide-react'
import Card from '../../../components/ui/Card'
import { RuleLabel } from '../../../components/ui/RuleLabel'
import { RULE_LABEL } from '../../../constants/ui/TextStyleConstants'
import Badge from '../../../components/ui/Badge'
import { evaluatePropFirm } from '../../../utils/journals/PropFirmUtility.js'
import { cn } from '../../../utils/styles/ClassNameUtility'
import { formatCt } from '../../../utils/time/DeskTimeUtility.js'
import { formatCurrency } from '../../../utils/formatting/FormatUtility'

function ProgressTile({ label, icon: Icon, current, target, formatter, intent = 'accent', sub }) {
  const pct = target > 0 ? Math.max(0, Math.min(100, (current / target) * 100)) : 0
  const formatValue = formatter ?? ((value) => formatCurrency(Math.abs(value)))
  const barClass =
    intent === 'danger'
      ? 'bg-danger'
      : intent === 'warning'
        ? 'bg-warning'
        : 'bg-[var(--ds-accent-fill)]'
  // Gaps live on the stack rather than on each child, so the optional caption
  // does not leave its margin behind when a firm omits it.
  return (
    <div className="bg-surface-2/40 flex flex-col gap-2 rounded-card border border-border p-4">
      <div className="flex items-center justify-between gap-3">
        <span className={cn('inline-flex items-center gap-2', RULE_LABEL)}>
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          {label}
        </span>
        <span className="text-xs tabular-nums text-text-muted">{pct.toFixed(0)}%</span>
      </div>
      <p className="text-xl font-semibold tabular-nums text-text">
        {formatValue(current)}
        <span className="ml-1.5 text-sm font-medium text-text-faint">/ {formatValue(target)}</span>
      </p>
      <div
        className="h-1.5 overflow-hidden rounded-full bg-surface-3"
        role="meter"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
      >
        <div
          className={cn('h-full rounded-full transition-[width] duration-200 ease-out', barClass)}
          style={{ width: `${pct}%` }}
        />
      </div>
      {sub && <p className="text-xs text-text-faint">{sub}</p>}
    </div>
  )
}

export default function PropFirmCard({ firm, trades }) {
  const snapshot = evaluatePropFirm(firm, trades)
  return (
    <Card
      title="Prop Firm Tracking"
      action={firm.programName ? <Badge variant="accent">{firm.programName}</Badge> : null}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <RuleLabel>Firm</RuleLabel>
            <p className="mt-1 font-medium text-text">{firm.firmName}</p>
            {firm.startedAt ? (
              <p className="text-xs text-text-faint">
                Since {formatCt(`${firm.startedAt}T12:00:00-05:00`, { dateStyle: 'medium' })}
              </p>
            ) : null}
          </div>
          <div className="text-right">
            <RuleLabel>Balance</RuleLabel>
            <p
              className={cn(
                'mt-1 tabular-nums',
                snapshot.drawdownBusted ? 'text-danger' : 'text-text'
              )}
            >
              {formatCurrency(snapshot.balance)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <ProgressTile
            label="Profit Target"
            icon={Target}
            current={Math.max(0, snapshot.profitMade)}
            target={snapshot.profitTarget}
            sub={
              snapshot.targetReached
                ? 'Target reached.'
                : `${formatCurrency(snapshot.targetRemaining)} to go`
            }
          />
          <ProgressTile
            label={`${firm.drawdownType === 'trailing' ? 'Trailing' : 'Static'} Drawdown Used`}
            icon={TrendingDown}
            current={snapshot.drawdownUsed}
            target={firm.maxDrawdown}
            intent={snapshot.drawdownUsed / firm.maxDrawdown > 0.6 ? 'danger' : 'accent'}
            sub={`Floor ${formatCurrency(snapshot.drawdownFloor)} · buffer ${formatCurrency(snapshot.drawdownBuffer)}`}
          />
          {firm.dailyLossLimit != null && (
            <ProgressTile
              label="Daily Loss Used"
              icon={OctagonAlert}
              current={snapshot.dailyLossUsed}
              target={firm.dailyLossLimit}
              intent={
                snapshot.dailyLossBreached
                  ? 'danger'
                  : snapshot.dailyLossUsed / firm.dailyLossLimit > 0.6
                    ? 'warning'
                    : 'accent'
              }
              sub={
                snapshot.worstDayBreached
                  ? `Worst day ${formatCurrency(snapshot.worstDay, { signed: true })} broke the limit.`
                  : `Today, against the firm's limit. Worst day ${formatCurrency(snapshot.worstDay, { signed: true })}.`
              }
            />
          )}
          {firm.minTradingDays != null && (
            <ProgressTile
              label="Days Traded"
              icon={CalendarClock}
              current={snapshot.daysTraded}
              target={firm.minTradingDays}
              formatter={(value) => `${value} days`}
              intent={snapshot.minDaysMet ? 'accent' : 'warning'}
              sub={
                snapshot.minDaysMet
                  ? 'Minimum met.'
                  : `${firm.minTradingDays - snapshot.daysTraded} more required`
              }
            />
          )}
          {firm.consistencyCapPct != null && (
            <div
              className={cn(
                'rounded-card border p-4',
                snapshot.consistencyBreached
                  ? 'border-warning/40 bg-[var(--ds-warning-soft)]/40'
                  : 'bg-surface-2/40 border-border'
              )}
            >
              <span className={cn('inline-flex items-center gap-2', RULE_LABEL)}>
                <Award className="h-3.5 w-3.5" aria-hidden="true" />
                Consistency Rule
              </span>
              <p className="mt-2 text-xl font-semibold tabular-nums text-text">
                {snapshot.consistencyShare.toFixed(1)}%
                <span className="ml-1.5 text-sm font-medium text-text-faint">
                  / {firm.consistencyCapPct}% cap
                </span>
              </p>
              <p className="mt-2 text-xs text-text-faint">
                Best day {formatCurrency(snapshot.bestDayPnl)} of{' '}
                {formatCurrency(Math.max(0, snapshot.profitMade))} total profit.
              </p>
            </div>
          )}
        </div>
      </div>
    </Card>
  )
}
