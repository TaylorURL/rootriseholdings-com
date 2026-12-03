import { useRef } from 'react'
import { useInView } from 'framer-motion'
import { Skeleton, SkeletonRegion } from '../ui/Skeleton'
import { cn } from '../../utils/styles/ClassNameUtility'

/**
 * Mounts a recharts chart only once it scrolls into view, so its draw-in animation is seen.
 * The box holds the chart's size from first paint, so nothing moves when the chart lands.
 *
 * @param {object} props
 * @param {number} props.height - the least height the box holds, whether or not the chart has
 *   mounted; a chart set to fill grows past it
 * @param {() => React.ReactNode} props.children - render-prop returning the chart
 * @param {string} [props.className]
 * @param {string} [props.label] - accessible name for the pending region
 */
export default function ChartInViewport({ height, children, className, label = 'Chart' }) {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, margin: '-40px' })

  return (
    <div ref={ref} className={cn('flex flex-col', className)} style={{ minHeight: height }}>
      {inView ? (
        <div className="content-enter flex flex-1 flex-col">{children()}</div>
      ) : (
        <SkeletonRegion label={`${label} loading`} className="flex flex-1 flex-col">
          <Skeleton className="w-full flex-1" />
        </SkeletonRegion>
      )}
    </div>
  )
}
