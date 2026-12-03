import { Suspense, lazy } from 'react'
import { cn } from '../../utils/styles/ClassNameUtility'
import { Skeleton, SkeletonRegion } from '../ui/Skeleton'
import { ChunkErrorBoundary, withChunkReload } from '../../services/routes/LazyRouteService.jsx'
import { useArrived } from '../../hooks/motion/useArrived.js'

const FXTickerRows = lazy(withChunkReload(() => import('./FXTickerRows')))

/** How many placeholder quotes stand in for the strip before any arrive. */
const PENDING_ITEMS = 8

// A placeholder quote the same size as a real one, so the strip is full height before quotes
// arrive and the page does not jump.
function PendingItem() {
  return (
    <span className="flex shrink-0 items-center gap-3 px-6 py-3">
      <Skeleton className="h-5 w-16 rounded-sm" />
      <Skeleton className="h-5 w-20 rounded-sm" />
      <Skeleton className="h-5 w-12 rounded-sm" />
    </span>
  )
}

function PendingStrip() {
  return (
    <SkeletonRegion label="Loading live rates" className="flex w-max">
      <div className="flex divide-x divide-border">
        {Array.from({ length: PENDING_ITEMS }, (_, index) => (
          <PendingItem key={index} />
        ))}
      </div>
    </SkeletonRegion>
  )
}

/**
 * A scrolling strip of live quotes from the shared stream. The track is doubled so the loop
 * has no seam; with reduced motion it stands still. The rows load after the page has settled;
 * until then the strip shows placeholders.
 *
 * @param {object} props
 * @param {string} [props.className]
 */
export default function FXTicker({ className }) {
  const arrived = useArrived()

  return (
    <div
      className={cn(
        'marquee-fade-x group relative flex overflow-hidden border-y border-border bg-bg-elevated',
        className
      )}
      aria-label="Live instrument rates"
    >
      {arrived ? (
        <ChunkErrorBoundary>
          <Suspense fallback={<PendingStrip />}>
            <FXTickerRows pending={<PendingStrip />} />
          </Suspense>
        </ChunkErrorBoundary>
      ) : (
        <PendingStrip />
      )}
    </div>
  )
}
