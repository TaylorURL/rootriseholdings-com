import { useEffect, useState } from 'react'

/**
 * Heavy live work (quotes, rows, the chart engine) waits for load and an idle moment, so it does
 * not freeze a prerendered page during hydration on a phone.
 */

/** How long the idle callback is given before the work is taken anyway. */
const IDLE_TIMEOUT_MS = 2_000

/** The wait that stands in for an idle callback where a browser has none. */
const IDLE_FALLBACK_MS = 200

function whenIdle(run) {
  if (typeof window.requestIdleCallback === 'function') {
    const handle = window.requestIdleCallback(run, { timeout: IDLE_TIMEOUT_MS })
    return () => window.cancelIdleCallback(handle)
  }
  const handle = window.setTimeout(run, IDLE_FALLBACK_MS)
  return () => window.clearTimeout(handle)
}

/**
 * Runs `start` after load and an idle moment; a page already loaded (or restored from the
 * back-forward cache) waits only for the idle callback.
 *
 * @param {() => void} start
 * @returns {() => void} cancels whichever wait is still outstanding
 */
function afterArrival(start) {
  let cancelIdle = null
  let cancelled = false
  const queue = () => {
    if (cancelled) return
    cancelIdle = whenIdle(() => {
      if (!cancelled) start()
    })
  }
  if (document.readyState === 'complete') queue()
  else window.addEventListener('load', queue, { once: true })
  return () => {
    cancelled = true
    window.removeEventListener('load', queue)
    if (cancelIdle) cancelIdle()
  }
}

/**
 * True once the page has loaded and gone idle. False on the first render on both server and
 * browser, so hydration sees the same markup.
 */
export function useArrived() {
  const [arrived, setArrived] = useState(false)
  useEffect(() => afterArrival(() => setArrived(true)), [])
  return arrived
}
