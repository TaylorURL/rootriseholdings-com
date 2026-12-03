/**
 * No ResizeObserver: writing the width inside one can move the scrollbar and loop. Only window
 * resizes and font loading change these columns, so the width is read the frame after those.
 *
 * @param {HTMLElement} element - the holder whose width the engine follows
 * @param {(width: number) => void} apply - hands the engine a whole-pixel width
 * @returns {() => void} teardown
 */
export function followChartWidth(element, apply) {
  let live = true
  let frame = 0

  const read = () => {
    frame = 0
    if (!live) return
    const width = element.clientWidth
    if (width) apply(Math.floor(width))
  }

  const schedule = () => {
    if (!live || frame) return
    frame = window.requestAnimationFrame(read)
  }

  read()
  window.addEventListener('resize', schedule)
  window.addEventListener('orientationchange', schedule)
  // Text can rewrap when web fonts finish loading, which changes the column width once.
  document.fonts?.ready.then(schedule, () => {})

  return () => {
    live = false
    if (frame) window.cancelAnimationFrame(frame)
    window.removeEventListener('resize', schedule)
    window.removeEventListener('orientationchange', schedule)
  }
}
