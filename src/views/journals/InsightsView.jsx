import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ArrowRight } from 'lucide-react'
import ChartInViewport from '../../components/charts/ChartInViewport'
import {
  AXIS_TICK,
  GAIN,
  GRID_DASH,
  GRID_STROKE,
  LOSS,
  ZERO_STROKE,
} from '../../constants/charts/ChartThemeConstants'
import { formatDayTick, formatUsdTick, niceTicks } from '../../utils/charts/ChartAxisUtility'
import PageHeader from '../../components/ui/PageHeader'
import Card from '../../components/ui/Card'
import { Figure } from '../../components/ui/Figure'
import { FigureRow } from '../../components/ui/FigureRow'
import { useJournal } from '../../hooks/journals/useJournal'
import { SETUP_TYPES, SESSIONS } from '../../constants/risk/RiskRuleConstants'
import { INSTRUMENTS } from '../../constants/instruments/InstrumentConstants'
import {
  closedTrades,
  summarize,
  breakdownBy,
  dailyPnl,
  streaks,
} from '../../utils/journals/JournalStatsUtility.js'
import {
  formatCurrency,
  formatR,
  signedColor,
  NO_VALUE,
} from '../../utils/formatting/FormatUtility'
import DailyTooltip from './parts/DailyTooltip'
import BreakdownCard from './parts/BreakdownCard'
import PropFirmCard from './parts/PropFirmCard'

export default function InsightsView() {
  const { trades, settings } = useJournal()
  const closed = useMemo(() => closedTrades(trades), [trades])
  const stats = useMemo(() => summarize(closed), [closed])
  const byDay = useMemo(() => dailyPnl(trades), [trades])
  const streak = useMemo(() => streaks(closed), [closed])
  const dailyAxis = useMemo(
    () =>
      niceTicks(
        Math.min(0, ...byDay.map((day) => day.pnl)),
        Math.max(0, ...byDay.map((day) => day.pnl))
      ),
    [byDay]
  )

  const setupRows = useMemo(
    () =>
      breakdownBy(
        closed,
        (trade) => trade.setup,
        SETUP_TYPES.map((entry) => ({ id: entry.id, label: `${entry.id} (${entry.longLabel})` }))
      ),
    [closed]
  )
  const sessionRows = useMemo(
    () =>
      breakdownBy(
        closed,
        (trade) => trade.session,
        SESSIONS.map((entry) => ({ id: entry.id, label: entry.label }))
      ),
    [closed]
  )
  const instrumentRows = useMemo(
    () =>
      breakdownBy(
        closed,
        (trade) => trade.symbol,
        INSTRUMENTS.map((entry) => ({ id: entry.symbol, label: entry.displaySymbol }))
      ),
    [closed]
  )
  const gradeRows = useMemo(
    () =>
      breakdownBy(
        closed,
        (trade) => trade.grade,
        ['A+', 'A', 'B'].map((grade) => ({ id: grade, label: grade }))
      ),
    [closed]
  )

  const activeFirm = settings.firms.find((firm) => firm.id === settings.activeFirmId) ?? null

  return (
    <div className="space-y-5">
      <PageHeader
        title="Insights"
        subtitle="Performance by instrument, setup, session, and grade. All of it realized."
      />

      {/* One strip of figures rather than six tiles: they are one reading of
          the same record, and six borders between them says otherwise. */}
      <FigureRow min="11rem">
        <Figure size="lg" label="Closed Trades" value={stats.trades} note={`${stats.wins} won`} />
        <Figure
          size="lg"
          label="Win Rate"
          value={stats.trades > 0 ? `${Math.round(stats.winRate * 100)}%` : NO_VALUE}
        />
        <Figure
          size="lg"
          label="Expectancy"
          value={stats.trades > 0 ? `${stats.expectancyR.toFixed(2)}R` : NO_VALUE}
          note="Average R per trade"
          tone={stats.expectancyR >= 0 ? 'text-positive' : 'text-danger'}
        />
        <Figure
          size="lg"
          label="Avg Win / Loss"
          value={
            stats.trades > 0
              ? `${formatR(stats.avgWinR)} / -${stats.avgLossR.toFixed(1)}R`
              : NO_VALUE
          }
        />
        <Figure
          size="lg"
          label="Total P&L"
          value={formatCurrency(stats.totalPnl, { signed: true })}
          note={`${formatR(stats.totalR)}, best streak ${streak.bestWin}W`}
          tone={signedColor(stats.totalPnl)}
        />
      </FigureRow>

      <Card
        title="Daily P&L"
        subtitle="Net realized result per CT day, in USD"
        action={
          byDay.length > 0 ? (
            <span className="flex items-center gap-3 text-[11px] font-medium text-text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[2px] bg-positive" aria-hidden="true" />
                Gain Day
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[2px] bg-danger" aria-hidden="true" />
                Loss Day
              </span>
            </span>
          ) : null
        }
      >
        {byDay.length === 0 ? (
          <p className="py-12 text-center text-sm text-text-faint">
            Charts draw as closed trades accumulate.
          </p>
        ) : (
          <ChartInViewport height={260}>
            {() => (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={byDay} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid
                    stroke={GRID_STROKE}
                    strokeDasharray={GRID_DASH}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="date"
                    tick={AXIS_TICK}
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    tickFormatter={formatDayTick}
                    minTickGap={40}
                  />
                  <YAxis
                    orientation="right"
                    domain={dailyAxis.domain}
                    ticks={dailyAxis.ticks}
                    tick={AXIS_TICK}
                    tickLine={false}
                    axisLine={false}
                    width={56}
                    tickMargin={6}
                    tickFormatter={(value) => formatUsdTick(value, { signed: true })}
                  />
                  {/* Break-even. Without it a column of losses reads as a column
                      of bars and the sign has to be taken off the axis. */}
                  <ReferenceLine y={0} stroke={ZERO_STROKE} strokeWidth={1} />
                  <Tooltip content={<DailyTooltip />} cursor={{ fill: 'var(--ds-neutral-soft)' }} />
                  {/* Capped so a first day of trading reads as one bar rather than a full-width slab. */}
                  <Bar
                    dataKey="pnl"
                    radius={2}
                    maxBarSize={40}
                    isAnimationActive
                    animationDuration={700}
                    animationEasing="ease-out"
                  >
                    {byDay.map((entry) => (
                      <Cell key={entry.date} fill={entry.pnl >= 0 ? GAIN : LOSS} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </ChartInViewport>
        )}
      </Card>

      {activeFirm ? (
        <PropFirmCard firm={activeFirm} trades={trades} />
      ) : (
        <Card title="Prop Firm Tracking">
          <p className="text-sm text-text-muted">
            Add a firm's drawdown, target, and consistency parameters to track an evaluation here.
          </p>
          <Link
            to="/app/account"
            className="focus-ring mt-3 inline-flex items-center gap-1 rounded-sm text-sm font-medium text-accent-bright transition-colors hover:text-accent"
          >
            Configure Under Account
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </Card>
      )}

      <div className="grid gap-5 xl:grid-cols-2">
        <BreakdownCard
          title="By Instrument"
          subtitle="Average R per trade, and total P&L"
          rows={instrumentRows}
        />
        <BreakdownCard
          title="By Setup"
          subtitle="Average R per trade, and total P&L"
          rows={setupRows}
        />
        <BreakdownCard
          title="By Session"
          subtitle="Average result per trade, by trading window"
          rows={sessionRows}
        />
        <BreakdownCard
          title="By Grade"
          subtitle="Average result per trade, by setup grade"
          rows={gradeRows}
        />
      </div>
    </div>
  )
}
