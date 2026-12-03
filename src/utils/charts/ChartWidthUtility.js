/**
 * Keeps a chart's width matched to its column without a ResizeObserver: writing the width
 * inside an observer can move the page scrollbar and loop ("ResizeObserver loop limit
 * exceeded"). Only the window size and font loading change these columns, so the width is
 * read on the frame after those events.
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
