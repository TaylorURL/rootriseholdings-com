/**
 * The durations, easings, stagger rhythm and reveal variants every surface
 * animates on.
 *
 * Variants animate transform and opacity alone, with the occasional filter, so
 * the compositor carries them rather than layout. The easings are the same
 * curves as the `--ds-ease-*` tokens in tokens.css, so a transition reads the
 * same whether CSS or JS is driving it.
 */

/* The bar's own curve, steeper into its settle than the page's, so a panel
   arrives rather than drifts. Mirrors --ds-ease-nav. */
export const EASE_NAV = [0.16, 1, 0.3, 1]

export const EASE_OUT = [0.22, 1, 0.36, 1]
export const EASE_DRAWER = [0.32, 0.72, 0, 1]

/** Duration scale (seconds). Cinematic for marketing reveals, crisp for UI. */
export const DURATION = {
  fast: 0.16,
  base: 0.28,
  slow: 0.5,
  cinematic: 0.72,
}

/** Default viewport config for scroll-reveal: fire once, slightly early. */
export const REVEAL_VIEWPORT = { once: true, margin: '-80px' }

/** How far a directional reveal travels when the caller names no distance. */
const OFFSET = 26

/**
 * @param {'up'|'down'|'left'|'right'|'none'} direction
 * @param {number} distance - px of travel
 * @param {boolean} reduce - reduced-motion active
 */
export function revealVariants(direction = 'up', distance = OFFSET, reduce = false) {
  const axis = direction === 'left' || direction === 'right' ? 'x' : 'y'
  const sign = direction === 'down' || direction === 'right' ? 1 : -1
  const from = reduce || direction === 'none' ? 0 : sign * -distance
  return {
    hidden: { opacity: 0, [axis]: from },
    visible: {
      opacity: 1,
      [axis]: 0,
      transition: { duration: DURATION.cinematic, ease: EASE_OUT },
    },
  }
}

export const blurUp = {
  hidden: { opacity: 0, y: 22, filter: 'blur(8px)' },
  visible: {
    opacity: 1,
    y: 0,
    filter: 'blur(0px)',
    transition: { duration: DURATION.cinematic, ease: EASE_OUT },
  },
}

/** Scale-in for framed panels. Enters at 0.96 so the panel settles rather than
 *  growing out of nothing. */
export const scaleIn = {
  hidden: { opacity: 0, scale: 0.96, y: 16 },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: { duration: DURATION.cinematic, ease: EASE_OUT },
  },
}

/**
 * @param {number} stagger - seconds between children
 * @param {number} delay - initial delay before the first child
 */
export function staggerParentWith(stagger = 0.08, delay = 0.05) {
  return { hidden: {}, visible: { transition: { staggerChildren: stagger, delayChildren: delay } } }
}
