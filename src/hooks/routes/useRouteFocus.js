import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * Moves focus to the new page's main region after a route change, so a screen reader doesn't
 * keep reading the old page. Attach the ref to a main element with tabIndex={-1}.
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
