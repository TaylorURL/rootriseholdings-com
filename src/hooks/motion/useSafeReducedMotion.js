import { useEffect, useState } from 'react'
import { useReducedMotion } from 'framer-motion'

/**
 * False until after hydration: the raw value differs from the prerendered page and makes React
 * drop to client rendering (errors #425 and #422).
 */
export function useSafeReducedMotion() {
  const value = useReducedMotion()
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  return mounted ? value : false
}
