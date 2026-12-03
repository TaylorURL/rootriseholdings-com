import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * Moves focus to the new page's main region after a client-side route change, as a full page
 * load would, so a screen reader doesn't keep reading the old page. Skipped on first render.
 *
 * Attach the returned ref to a main element carrying tabIndex={-1}.
 */
export function useRouteFocus() {
  const { pathname } = useLocation()
  const ref = useRef(null)
  const mounted = useRef(false)

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true
      return
    }
    ref.current?.focus({ preventScroll: true })
  }, [pathname])

  return ref
}
