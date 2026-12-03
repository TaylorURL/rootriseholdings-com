import { Skeleton, SkeletonRegion } from '../ui/Skeleton'

// The loading placeholder every route shows while its code downloads. It fades in after a
// delay, so a fast load shows nothing instead of a flash of grey boxes.
export default function RoutePending() {
  return (
    <SkeletonRegion label="Loading the page" className="pending-in space-y-6">
      <Skeleton className="h-8 w-56 rounded-control" />
      <Skeleton className="h-4 w-80 rounded-sm" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Skeleton className="h-64 w-full rounded-card" />
        <Skeleton className="h-64 w-full rounded-card" />
      </div>
    </SkeletonRegion>
  )
}
