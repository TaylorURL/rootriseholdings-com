import { formatDayTick } from '../../../constants/charts/ChartThemeConstants'
import { ChartTooltipShell, TooltipRow } from '../../../components/charts/ChartTooltip'
import { formatCurrency, formatR, signedColor } from '../../../utils/formatting/FormatUtility'

export default function DailyTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const { date, pnl, r, trades } = payload[0].payload
  return (
    <ChartTooltipShell>
      <p className="font-medium tabular-nums text-text-faint">{formatDayTick(date)}</p>
      <TooltipRow
        label="Net P&L"
        value={formatCurrency(pnl, { signed: true })}
        tone={signedColor(pnl)}
      />
      <TooltipRow label="Result" value={formatR(r)} tone={signedColor(r)} />
      <TooltipRow label="Trades" value={trades} />
    </ChartTooltipShell>
  )
}
