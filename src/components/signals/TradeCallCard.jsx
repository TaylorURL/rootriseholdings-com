import { ArrowDownRight, ArrowUpRight, MinusCircle } from 'lucide-react'
import Badge from '../ui/Badge'
import { Figure } from '../ui/Figure'
import { FigureRow } from '../ui/FigureRow'
import { RULE_LABEL } from '../../constants/ui/TextStyleConstants'
import { cn } from '../../utils/styles/ClassNameUtility'
import { decimalsForInstrument } from '../../utils/instruments/InstrumentUtility'
import { INSTRUMENT_META } from '../../constants/instruments/InstrumentConstants'
import { SETUP_NAMES } from '../../constants/risk/RiskRuleConstants'
import { formatInstrumentPrice } from '../../utils/formatting/FormatUtility'
import { formatCt } from '../../utils/time/DeskTimeUtility'

/**
 * A trade call shown as an order ticket. Side, instrument and entry share the top line; stop,
 * target and reward-to-risk sit below, lined up for comparison. Scores are stated in words.
 */

/** What a call from the record is doing, as a badge. */
const STATUS = {
  live: { label: 'Live', variant: 'warning' },
  filled: { label: 'In Trade', variant: 'buy' },
  target: { label: 'Target', variant: 'positive' },
  stop: { label: 'Stopped', variant: 'danger' },
  expired: { label: 'Expired', variant: 'neutral' },
}

function Level({ label, value, symbol, tone, title }) {
  return (
    <Figure
      label={label}
      title={title}
      tone={tone}
      value={formatInstrumentPrice(value, symbol, decimalsForInstrument(symbol))}
    />
  )
}

/**
 * @param {object} props
 * @param {string} props.symbol
 * @param {object|null} props.call - from deriveTradeCall, or a signal off the record
 * @param {string|null} [props.standDown] - why there is no call
 * @param {string} [props.timeframe]
 * @param {string} [props.status] - a record status, drawn as a badge
 * @param {number} [props.publishedAt] - epoch ms, drawn beside the status
 * @param {boolean} [props.compact] - drop the reasons list
 */
export default function TradeCallCard({
  symbol,
  call,
  standDown,
  timeframe,
  status,
  publishedAt,
  compact = false,
}) {
  const meta = INSTRUMENT_META[symbol]
  const name = meta?.displaySymbol ?? symbol

  if (!call) {
    // Name the instrument, or a row of these cards cannot be told apart.
    return (
      <div className="rounded-control border border-dashed border-border px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold tabular-nums text-text">{name}</span>
          {timeframe && <Badge variant="neutral">{timeframe}</Badge>}
          <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-text-faint">
            <MinusCircle className="h-3.5 w-3.5" aria-hidden="true" />
            No Trade
          </span>
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-text-muted">
          {standDown ?? 'The read does not describe a trade right now.'}
        </p>
      </div>
    )
  }

  const isBuy = call.side === 'BUY'
  const Arrow = isBuy ? ArrowUpRight : ArrowDownRight
  const badge = status ? STATUS[status] : null
  const reasons = call.reasons ?? []
  const setupName = SETUP_NAMES[call.setup]

  return (
    <div
      className={cn(
        'rounded-control border px-4 py-3',
        isBuy
          ? 'bg-[var(--ds-accent-soft)]/25 border-[var(--ds-accent-soft)]'
          : 'bg-[var(--ds-danger-soft)]/25 border-[var(--ds-danger-soft)]'
      )}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span
          className={cn(
            'inline-flex items-center gap-1 text-base font-semibold tabular-nums',
            isBuy ? 'text-accent-bright' : 'text-danger'
          )}
        >
          <Arrow className="h-4 w-4" aria-hidden="true" />
          {call.side} {name}
        </span>
        <span className="inline-flex items-baseline gap-1.5">
          <span className={RULE_LABEL}>Entry</span>
          <span className="text-xl font-semibold tabular-nums leading-none text-text">
            {formatInstrumentPrice(call.entry, symbol, decimalsForInstrument(symbol))}
          </span>
        </span>
        <span className="ml-auto whitespace-nowrap text-xs text-text-faint">
          {publishedAt ? `${formatCt(publishedAt)} CT` : timeframe}
          {publishedAt && timeframe ? ` · ${timeframe}` : ''}
        </span>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Badge variant="accent" title="The grade this setup cleared the desk's gate at">
          {call.grade}
        </Badge>
        {/* The full setup name at every width: on a phone the code alone is unclear, and
            `title` only helps on desktop. */}
        <Badge variant="neutral">{setupName ? `${call.setup} · ${setupName}` : call.setup}</Badge>
        {badge && <Badge variant={badge.variant}>{badge.label}</Badge>}
      </div>

      {/* Three figures, not four: a fourth column in a narrow rail could not fit
          "Continuation", so the scores are written out below. */}
      <FigureRow className="mt-3" min="5.25rem">
        <Level label="Stop" value={call.stop} symbol={symbol} tone="text-danger" />
        <Level label="Target" value={call.target} symbol={symbol} tone="text-positive" />
        <Figure
          label="R:R"
          note="Reward to risk"
          value={`${call.rewardToRisk.toFixed(2)}R`}
          tone="text-positive"
        />
      </FigureRow>

      {call.continuation != null && (
        <p className="mt-2 text-xs tabular-nums text-text-faint">
          Continuation {Math.round(call.continuation)}, reversal risk{' '}
          {Math.round(call.reversalRisk)}
        </p>
      )}

      {call.target2 != null && (
        <p className="mt-1 text-xs tabular-nums text-text-faint">
          Runners {formatInstrumentPrice(call.target2, symbol, decimalsForInstrument(symbol))} and{' '}
          {formatInstrumentPrice(call.target3, symbol, decimalsForInstrument(symbol))}
        </p>
      )}

      {!compact && reasons.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-border pt-3">
          {reasons.map((reason) => (
            <li key={reason} className="text-xs leading-relaxed text-text-muted">
              {reason}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
