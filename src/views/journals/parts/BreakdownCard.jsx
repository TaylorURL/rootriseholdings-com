import Card from '../../../components/ui/Card'
import { RULE_LABEL } from '../../../constants/ui/TextStyleConstants'
import { cn } from '../../../utils/styles/ClassNameUtility'
import { formatCurrency, signedColor } from '../../../utils/formatting/FormatUtility'

/**
 * Expectancy as a bar right of zero for a winning group and left for a losing one, with the
 * exact figure at its tip. Bars in one card share a scale so their lengths compare.
 */
function ExpectancyBar({ value, scale }) {
  const share = scale > 0 ? Math.min(1, Math.abs(value) / scale) : 0
  const up = value >= 0
  return (
    <div className="relative h-5 w-full" aria-hidden="true">
      <span className="absolute inset-y-0 left-1/2 w-px bg-border-strong" />
      <span
        className={cn(
          'absolute top-1/2 h-2 -translate-y-1/2 rounded-sm',
          up ? 'left-1/2 bg-positive' : 'right-1/2 bg-danger'
        )}
        style={{ width: `${Math.max(share * 50, 0.75)}%` }}
      />
    </div>
  )
}

export default function BreakdownCard({ title, subtitle, rows }) {
  const scale = rows.reduce((max, row) => Math.max(max, Math.abs(row.expectancyR)), 0)
  return (
    <Card title={title} subtitle={subtitle} padded={false}>
      {rows.length === 0 ? (
        <p className="px-5 py-10 text-center text-[13px] text-text-faint">
          No closed trades in this cut yet.
        </p>
      ) : (
        <div className="overflow-x-auto px-5 pb-3 pt-3">
          <table className="w-full min-w-[26rem] text-[13px]">
            <thead>
              <tr className={cn('whitespace-nowrap text-left', RULE_LABEL)}>
                <th scope="col" className="pb-2 pr-3 font-normal">
                  Name
                </th>
                <th scope="col" className="w-[38%] pb-2 text-center font-normal">
                  Expectancy (R)
                </th>
                <th scope="col" className="pb-2 pl-3 text-right font-normal">
                  Trades
                </th>
                <th scope="col" className="pb-2 pl-3 text-right font-normal">
                  Win Rate
                </th>
                <th scope="col" className="pb-2 pl-3 text-right font-normal">
                  P&L
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key} className="border-t border-border">
                  <th scope="row" className="py-2.5 pr-3 text-left font-medium text-text">
                    {row.label}
                  </th>
                  <td className="py-2.5">
                    <div className="flex items-center gap-2">
                      <ExpectancyBar value={row.expectancyR} scale={scale} />
                      <span
                        className={cn(
                          'w-12 shrink-0 text-right text-xs font-semibold tabular-nums',
                          signedColor(row.expectancyR)
                        )}
                      >
                        {row.expectancyR >= 0 ? '+' : ''}
                        {row.expectancyR.toFixed(2)}R
                      </span>
                    </div>
                  </td>
                  <td className="py-2.5 pl-3 text-right tabular-nums text-text-muted">
                    {row.trades}
                  </td>
                  <td className="py-2.5 pl-3 text-right tabular-nums text-text-muted">
                    {Math.round(row.winRate * 100)}%
                  </td>
                  <td
                    className={cn(
                      'py-2.5 pl-3 text-right font-medium tabular-nums',
                      signedColor(row.totalPnl)
                    )}
                  >
                    {formatCurrency(row.totalPnl, { signed: true })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
