/**
 * Every chart keeps these rules: green is a gain and red a loss (nothing else uses either), axes
 * show units, a zero or starting line is labelled, and a tooltip names every figure.
 */

const AXIS_COLOR = 'var(--ds-text-faint)'
export const AXIS_TICK = { fill: AXIS_COLOR, fontSize: 11, fontFamily: 'var(--ds-font-sans)' }
export const GRID_STROKE = 'var(--ds-border)'
export const GRID_DASH = '2 4'
export const CURSOR_STROKE = 'var(--ds-border-strong)'
export const ZERO_STROKE = 'var(--ds-border-strong)'
export const GAIN = 'var(--ds-positive)'
export const LOSS = 'var(--ds-danger)'

/** A label drawn on a reference line, in the chart's own quiet ink. */
export const REFERENCE_LABEL = {
  fill: 'var(--ds-text-muted)',
  fontSize: 11,
  fontWeight: 500,
  fontFamily: 'var(--ds-font-sans)',
}

export const DRAW = { isAnimationActive: true, animationDuration: 700, animationEasing: 'ease-out' }
