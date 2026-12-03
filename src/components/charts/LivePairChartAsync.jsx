import { Suspense, forwardRef, lazy, useEffect, useRef, useState } from 'react'
import { useInView } from 'framer-motion'
import { Skeleton, SkeletonRegion } from '../ui/Skeleton'
import { ChunkErrorBoundary, withChunkReload } from '../../services/routes/LazyRouteService.jsx'
import { useInstrumentQuote } from '../../hooks/markets/useInstrumentQuotes.js'
import { useArrived } from '../../hooks/motion/useArrived.js'

const LivePairChart = lazy(withChunkReload(() => import('./LivePairChart')))

/** How far outside the viewport a slot counts as worth fetching the engine for. */
const NEAR_VIEWPORT = '200px'

// The placeholder, the same markup in the prerendered page and the first browser render.
// It includes the header row (unless `compact`), so nothing shifts when the price arrives.
const ChartPending = forwardRef(function ChartPending({ height, compact }, ref) {
  return (
    <SkeletonRegion
      ref={ref}
      label="Loading the chart"
      className="flex flex-col"
      data-chart-slot=""
    >
      {!compact && (
        <div className="mb-3 flex items-center justify-between">
          <Skeleton className="h-7 w-24 rounded-sm" />
          <Skeleton className="h-7 w-28 rounded-sm" />
        </div>
      )}
      <Skeleton className="w-full" style={{ height }} />
    </SkeletonRegion>
  )
})

/**
 * The sparkline, loading its chart engine only when needed. The engine is requested once the
 * page has hydrated (avoids React #421 and keeps 100 KB out of hydration), the slot is near the
 * viewport, and the instrument has a price. An instrument with no price is moved to the
 * chart's unavailable state when the browser is idle.
 *
 * @param {object} props
 * @param {string} props.symbol - instrument symbol, e.g. 'XAUUSD'
 * @param {number} [props.height=220]
 * @param {boolean} [props.compact=false] - the chart hides its header row
 */
export default function LivePairChartAsync({ symbol, height = 220, compact = false, ...rest }) {
  const slotRef = useRef(null)
  const near = useInView(slotRef, { once: true, margin: NEAR_VIEWPORT })
  const arrived = useArrived()
  const ready = arrived && near
  const priced = Boolean(useInstrumentQuote(symbol, { enabled: ready }))
  const [unpriced, setUnpriced] = useState(false)

  useEffect(() => {
    if (!ready) return undefined
    if (typeof window.requestIdleCallback === 'function') {
      const handle = window.requestIdleCallback(() => setUnpriced(true), { timeout: 4_000 })
      return () => window.cancelIdleCallback(handle)
    }
    const handle = window.setTimeout(() => setUnpriced(true), 1_200)
    return () => window.clearTimeout(handle)
  }, [ready])

  if (!ready || (!priced && !unpriced))
    return <ChartPending ref={slotRef} height={height} compact={compact} />

  return (
    <ChunkErrorBoundary>
      <Suspense fallback={<ChartPending height={height} compact={compact} />}>
        <LivePairChart symbol={symbol} height={height} compact={compact} {...rest} />
      </Suspense>
    </ChunkErrorBoundary>
  )
}
