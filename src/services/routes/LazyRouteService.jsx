import { Component, lazy } from 'react'

const RELOAD_KEY = 'rr.chunk-reload'

/**
 * True when a new deploy renamed a chunk the open tab still asks for. iOS Safari 26 reports it
 * through the lazy component's `_result`, so that message counts too.
 */
function isStaleChunkError(error) {
  if (!error) return false
  const msg = String(error.message || error || '')
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('Failed to load') ||
    msg.includes('Load failed') ||
    msg.includes('MIME type') ||
    msg.includes('module script') ||
    msg.includes('Unexpected token') ||
    msg.includes('without a default export') ||
    msg.includes('_result') ||
    (error instanceof TypeError && (msg.includes("reading 'default'") || msg.includes(".default'")))
  )
}

/**
 * Returns true when a reload was scheduled. A sessionStorage timestamp stops a reload loop when
 * the server itself is broken.
 */
export function reloadOnce() {
  try {
    const stamp = sessionStorage.getItem(RELOAD_KEY)
    if (stamp && Date.now() - Number(stamp) < 30_000) return false
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
  } catch {
    // Private mode or storage full: reload anyway; the worst case is one extra try.
  }
  const url = new URL(window.location.href)
  url.searchParams.set('_cr', Date.now())
  window.location.replace(url)
  return true
}

export class ChunkErrorBoundary extends Component {
  state = { tripped: false }

  static getDerivedStateFromError(error) {
    if (isStaleChunkError(error)) {
      reloadOnce()
      return { tripped: true }
    }
    throw error
  }

  render() {
    if (this.state.tripped) return null
    return this.props.children
  }
}

export function withChunkReload(load) {
  return () =>
    load()
      .then((module) => {
        if (!module || typeof module.default === 'undefined') {
          if (reloadOnce()) return new Promise(() => {})
          throw new TypeError('Chunk resolved without a default export')
        }
        return module
      })
      .catch((error) => {
        // A failed import means this tab's chunk is gone; reload to get the current page.
        if (reloadOnce()) return new Promise(() => {})
        throw error
      })
}

/**
 * Renders at once when the code is already preloaded: plain `React.lazy` always suspends first,
 * which would swap a prerendered page for the loading state.
 */
export function lazyRoute(loader) {
  const safeLoader = withChunkReload(loader)
  let loaded = null
  const Pending = lazy(() =>
    safeLoader().then((module) => {
      loaded = module
      return module
    })
  )

  function Route(props) {
    if (loaded) {
      const Resolved = loaded.default
      return <Resolved {...props} />
    }
    return <Pending {...props} />
  }

  Route.preload = () =>
    safeLoader().then((module) => {
      loaded = module
      return module
    })

  return Route
}
