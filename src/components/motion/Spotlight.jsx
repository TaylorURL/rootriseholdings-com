import { cn } from '../../utils/styles/ClassNameUtility'
import { usePointerGlow } from '../../hooks/motion/usePointerGlow'

/**
 * A cursor-following glow, painted on one element so it stays cheap. The static gradient is the
 * reduced-motion fallback.
 *
 * @param {object} props
 * @param {React.ReactNode} props.children
 * @param {string} [props.className]
 * @param {string} [props.as='div']
 */
export function SpotlightCard({ children, className, as: Tag = 'div', ...rest }) {
  const { ref, onPointerMove, onPointerLeave } = usePointerGlow()
  return (
    <Tag
      ref={ref}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      className={cn('group relative overflow-hidden', className)}
      {...rest}
    >
      <span
        className="spotlight pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-200 ease-out [@media(hover:hover)]:group-hover:opacity-100"
        aria-hidden="true"
      />
      {children}
    </Tag>
  )
}
