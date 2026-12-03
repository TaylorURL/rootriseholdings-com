import { useCallback, useRef } from 'react'

/**
 * @returns {{ ref: React.RefObject, onPointerMove: Function, onPointerLeave: Function }}
 */
export function usePointerGlow() {
  const ref = useRef(null)

  const onPointerMove = useCallback((event) => {
    const node = ref.current
    if (!node || event.pointerType === 'touch') return
    const rect = node.getBoundingClientRect()
    node.style.setProperty('--mx', `${((event.clientX - rect.left) / rect.width) * 100}%`)
    node.style.setProperty('--my', `${((event.clientY - rect.top) / rect.height) * 100}%`)
  }, [])

  const onPointerLeave = useCallback(() => {
    const node = ref.current
    if (!node) return
    node.style.setProperty('--mx', '50%')
    node.style.setProperty('--my', '50%')
  }, [])

  return { ref, onPointerMove, onPointerLeave }
}
