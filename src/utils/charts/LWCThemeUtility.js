/**
 * Turns the site's CSS color tokens into the plain colors the canvas chart needs (it cannot
 * read CSS variables). Reads them from an element inside the chart's shell, not `:root`,
 * because each shell can set its own `data-theme`.
 */

/** Tokens a chart needs, and what to fall back to when one cannot be read. */
const FALLBACKS = {
  '--ds-positive': '#2ebd85',
  '--ds-danger': '#ff5b6e',
  '--ds-accent-bright': '#bdb5ff',
  '--ds-border': '#26272d',
  '--ds-border-strong': '#35363d',
  '--ds-text-faint': '#8f909b',
  '--ds-text-muted': '#a8a9b3',
  '--ds-surface': '#16171d',
  '--ds-bg': '#0e0f13',
}

/**
 * @param {Element|null} element - anything inside the shell the chart lives in
 * @returns {Record<string, string>} token name to a concrete colour
 */
export function resolveTokens(element) {
  const target = element ?? (typeof document === 'undefined' ? null : document.documentElement)
  if (!target || typeof window === 'undefined') return { ...FALLBACKS }
  const styles = window.getComputedStyle(target)
  const resolved = {}
  for (const [token, fallback] of Object.entries(FALLBACKS)) {
    const value = styles.getPropertyValue(token).trim()
    resolved[token] = value || fallback
  }
  return resolved
}

/**
 * The chart's options, built from the tokens. Vertical touch drag is off, so a finger
 * scrolls the page instead of getting stuck on the chart; horizontal drag and pinch stay on.
 *
 * @param {Record<string,string>} tokens - from {@link resolveTokens}
 * @param {object} [options]
 * @param {boolean} [options.timeAxis=true] - draw the time scale
 * @param {boolean} [options.priceAxis=true] - draw the price scale
 * @param {boolean} [options.grid=true]
 * @param {boolean} [options.interactive=true] - allow pan and zoom
 */
export function chartOptions(
  tokens,
  { timeAxis = true, priceAxis = true, grid = true, interactive = true } = {}
) {
  return {
    layout: {
      background: { color: 'transparent' },
      textColor: tokens['--ds-text-faint'],
      fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", Geist, system-ui, sans-serif',
      fontSize: 12,
      // The TradingView license needs credit and a link where a reader can see it. The footer
      // and account screen give that credit, so the logo can stay off; keep both together.
      attributionLogo: false,
    },
    grid: {
      vertLines: { visible: false },
      horzLines: { visible: grid, color: tokens['--ds-border'], style: 1 },
    },
    rightPriceScale: {
      visible: priceAxis,
      borderVisible: false,
      scaleMargins: { top: 0.12, bottom: 0.12 },
    },
    timeScale: {
      visible: timeAxis,
      borderVisible: false,
      timeVisible: true,
      secondsVisible: false,
      rightOffset: 2,
      barSpacing: 8,
      lockVisibleTimeRangeOnResize: true,
    },
    crosshair: {
      mode: 1,
      vertLine: {
        color: tokens['--ds-border-strong'],
        width: 1,
        style: 3,
        labelBackgroundColor: tokens['--ds-surface'],
      },
      horzLine: {
        color: tokens['--ds-border-strong'],
        width: 1,
        style: 3,
        labelBackgroundColor: tokens['--ds-surface'],
      },
    },
    // Vertical touch drag stays with the page, so a chart never traps a scroll.
    handleScroll: {
      mouseWheel: interactive,
      pressedMouseMove: interactive,
      horzTouchDrag: interactive,
      vertTouchDrag: false,
    },
    handleScale: {
      axisPressedMouseMove: interactive,
      mouseWheel: interactive,
      pinch: interactive,
    },
  }
}
