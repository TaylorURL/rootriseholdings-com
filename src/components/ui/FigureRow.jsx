import { cn } from '../../utils/styles/ClassNameUtility'

/**
 * A row of labelled figures with hairlines between them. auto-fit sizes the row to its
 * column, not the window. Each figure draws its own ring, so empty grid cells stay blank.
 */
export function FigureRow({ children, min = '6.5rem', className }) {
  return (
    <dl
      className={cn('grid overflow-hidden rounded-card shadow-[var(--ds-edge)]', className)}
      style={{ gridTemplateColumns: `repeat(auto-fit, minmax(${min}, 1fr))` }}
    >
      {children}
    </dl>
  )
}
