import { cn } from '../../utils/styles/ClassNameUtility'
import { usePointerGlow } from '../../hooks/motion/usePointerGlow'

/**
 * A surface with a cursor-following purple spotlight. The glow layer sits behind
 * the content and is masked to the card bounds. Pure paint on a single element,
 * so it stays cheap; the static gradient is a fine reduced-motion fallback.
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
