import { motion } from 'framer-motion'
import { REVEAL_VIEWPORT, staggerParentWith } from '../../utils/motion/MarketingMotionUtility'

/**
 * @param {object} props
 * @param {React.ReactNode} props.children
 * @param {number} [props.stagger=0.08] - seconds between children
 * @param {number} [props.delay=0.05] - delay before the first child
 * @param {React.ElementType} [props.as='div']
 * @param {string} [props.className]
 * @param {boolean} [props.once=true]
 */
export function StaggerGroup({
  children,
  stagger = 0.08,
  delay = 0.05,
  as = 'div',
  className,
  once = true,
  ...rest
}) {
  const MotionTag = motion[as] ?? motion.div
  return (
    <MotionTag
      className={className}
      variants={staggerParentWith(stagger, delay)}
      initial="hidden"
      whileInView="visible"
      viewport={{ ...REVEAL_VIEWPORT, once }}
      {...rest}
    >
      {children}
    </MotionTag>
  )
}
