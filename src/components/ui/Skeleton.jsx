import { forwardRef } from 'react'
import { cn } from '../../utils/styles/ClassNameUtility'

/**
 * The loading placeholder every screen builds from, so a placeholder matches the size and
 * position of what replaces it. Each is aria-hidden; the wrapping region carries the status
 * role, so a screen reader hears "loading" once. index.css stops the shimmer for reduced motion.
 */

/**
 * @param {object} props
 * @param {string} [props.className] - sizing/radius utilities matching the real content
 * @param {object} [props.style] - for a box whose size is a runtime number rather than a utility
 */
export function Skeleton({ className, style }) {
  return (
    <span
      aria-hidden="true"
      style={style}
      className={cn('skeleton block bg-surface-2', className)}
    />
  )
}

/**
 * A run of text lines. The last line is short, the way a real paragraph ends.
 *
 * @param {object} props
 * @param {number} [props.lines=3]
 * @param {string} [props.className]
 */
export function SkeletonText({ lines = 3, className }) {
  return (
    <span className={cn('block space-y-2', className)}>
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton
          key={index}
          className={cn('h-3.5 rounded-sm', index === lines - 1 ? 'w-2/5' : 'w-full')}
        />
      ))}
    </span>
  )
}

/**
 * Wraps a loading region so screen readers hear its state once. The ref is passed through so a
 * caller can watch where the content will appear (for example, near the viewport).
 *
 * @param {object} props
 * @param {string} props.label - what is loading, e.g. "Loading the briefing"
 * @param {React.ReactNode} props.children
 * @param {string} [props.className]
 */
export const SkeletonRegion = forwardRef(function SkeletonRegion(
  { label, children, className, ...rest },
  ref
) {
  return (
    <div
      ref={ref}
      role="status"
      aria-busy="true"
      aria-label={label}
      className={className}
      {...rest}
    >
      {children}
    </div>
  )
})
