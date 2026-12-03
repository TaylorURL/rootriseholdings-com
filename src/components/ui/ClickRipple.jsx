import { useEffect } from 'react'

// A ring at the cursor on every click. One fixed layer that ignores pointer events; each ring
// removes itself when done. Off for reduced motion.
export default function ClickRipple() {
  useEffect(() => {
    const layer = document.createElement('div')
    layer.className = 'click-layer'
    document.body.appendChild(layer)

    const still = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onPointerDown = (event) => {
      if (still.matches || event.button !== 0) return
      const ripple = document.createElement('span')
      ripple.className = 'click-ripple'
      ripple.style.left = `${event.clientX}px`
      ripple.style.top = `${event.clientY}px`
      layer.appendChild(ripple)
      ripple.addEventListener('animationend', () => ripple.remove())
    }

    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      layer.remove()
    }
  }, [])

  return null
}
