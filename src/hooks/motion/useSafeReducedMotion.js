import { useEffect, useState } from 'react'
import { useReducedMotion } from 'framer-motion'

/**
 * The reduced-motion preference, reported false until after hydration. The raw value differs
 * between the prerendered page and the first client render, which makes React drop the page to
 * client rendering (errors #425 and #422).
 */
export function useSafeReducedMotion() {
  const value = useReducedMotion()
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  return mounted ? value : false
}
