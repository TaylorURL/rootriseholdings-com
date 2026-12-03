import TradeCallCard from './TradeCallCard'
import { PANEL_TITLE } from '../../constants/ui/TextStyleConstants'
import { cn } from '../../utils/styles/ClassNameUtility'
import { formatCt } from '../../utils/time/DeskTimeUtility'

/**
 * The calls standing right now, drawn the same on every screen that shows them. An empty
 * panel says whether nothing is standing or nothing was read.
 */

// The sweep runs every two minutes, so a heartbeat older than this means the sweep stopped.
const SWEEP_STALE_MS = 10 * 60 * 1000

function sweepIsCurrent(run, now) {
  const ran = run?.ranAt ? new Date(run.ranAt).getTime() : NaN
  if (!Number.isFinite(ran)) return false
  return now - ran < SWEEP_STALE_MS
}

// What the last pass did and when: "called nothing" and "never reached the market" look the
// same as an empty record otherwise.
function describeDeskSweep(run, now) {
  const at = `${formatCt(run.ranAt)} CT`
  if (!sweepIsCurrent(run, now)) return `last swept the market at ${at}`
  if (!run.ok) return `could not read the market at ${at}`
  const held = run.withheld?.length ?? 0
  const reading =
    run.read < run.instruments
      ? `swept ${run.read} of ${run.instruments} instruments at ${at}`
      : `swept ${run.instruments} instruments at ${at}`
  return held > 0 ? `${reading}, ${held} too thin to call` : reading
}

/**
 * @param {object} props
 * @param {object[]} props.signals - the calls that have not settled, newest first
 * @param {object|null} [props.sweep] - the desk's sweep heartbeat
 * @param {string|null} [props.recordError] - why the record could not be read
 * @param {boolean} [props.compact] - drop the reasons under each call
 * @param {React.ReactNode} [props.action] - a control that belongs to this panel
 * @param {string} [props.className]
 * @param {number} [props.now] - epoch ms, so the sweep's age can be told
 */
export default function StandingCalls({
  signals,
  sweep = null,
  recordError = null,
  compact = false,
  action,
  className,
  now = Date.now(),
}) {
  return (
    <section className={cn('panel-static overflow-hidden', className)}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-5 pb-2 pt-5">
        <h2 className={PANEL_TITLE}>Standing Calls</h2>
        <div className="min-w-2 flex-1" />
        <span className="text-xs text-text-faint">
          {signals.length} standing on the record
          {sweep ? ` · ${describeDeskSweep(sweep, now)}` : ''}
        </span>
        {action}
      </header>
      <div className="p-4">
        {signals.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-text-faint">
            {recordError
              ? 'The record could not be read.'
              : sweep && !sweepIsCurrent(sweep, now)
                ? `Nothing is standing. The desk last read the market at ${formatCt(sweep.ranAt)} CT.`
                : sweep && !sweep.ok
                  ? 'Nothing is standing, and the desk could not read the market on its last pass.'
                  : 'No call is standing. The sweep publishes one when structure produces it.'}
          </p>
        ) : (
          <div className={cn('grid gap-4', signals.length > 1 && 'xl:grid-cols-2')}>
            {signals.map((signal) => (
              <TradeCallCard
                key={signal.id}
                symbol={signal.symbol}
                call={signal}
                timeframe={signal.timeframe}
                status={signal.status}
                publishedAt={signal.emittedAt}
                compact={compact}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
