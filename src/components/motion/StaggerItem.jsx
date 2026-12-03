import { motion } from 'framer-motion'
import { DURATION, EASE_OUT } from '../../utils/motion/MarketingMotionUtility'
import { useSafeReducedMotion } from '../../hooks/motion/useSafeReducedMotion'

/**
 * A single staggered child. Must sit inside a {@link StaggerGroup}.
 *
 * @param {object} props
 * @param {React.ReactNode} props.children
 * @param {'up'|'down'|'left'|'right'} [props.direction='up']
 * @param {number} [props.distance=22]
 * @param {React.ElementType} [props.as='div']
 * @param {string} [props.className]
 */
export function StaggerItem({
  children,
  direction = 'up',
  distance = 22,
  as = 'div',
  className,
  ...rest
}) {
  const reduce = useSafeReducedMotion()
  const MotionTag = motion[as] ?? motion.div
  const axis = direction === 'left' || direction === 'right' ? 'x' : 'y'
  const sign = direction === 'down' || direction === 'right' ? 1 : -1
  const from = reduce ? 0 : sign * -distance

  return (
    <MotionTag
      className={className}
      variants={{
        hidden: { opacity: 0, [axis]: from },
        visible: { opacity: 1, [axis]: 0, transition: { duration: DURATION.slow, ease: EASE_OUT } },
      }}
      {...rest}
    >
      {children}
    </MotionTag>
  )
}
