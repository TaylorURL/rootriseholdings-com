import { Component, lazy } from 'react'

const RELOAD_KEY = 'rr.chunk-reload'

/**
 * True when a chunk failed because a new deploy renamed it while the tab still had the old
 * page. iOS Safari 26 reports the same failure through the lazy component's `_result`, so
 * that message counts too.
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
 * Reloads once so the browser gets the current page and its chunk names. A sessionStorage
 * timestamp stops a reload loop when the server itself is broken. Returns true when a reload
 * was scheduled. main.jsx uses it too.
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
 * A route that loads its own code and renders at once when that code is already preloaded.
 * Plain `React.lazy` always suspends on first render, which would swap a prerendered page
 * for the loading state. Reloads once if a deploy renamed the chunk.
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
