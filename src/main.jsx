import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import App from './App.jsx'
import { preloadRoute } from './services/routes/PreloadRouteService.js'
import { reloadOnce } from './services/routes/LazyRouteService.jsx'
import './styles/index.css'

// React fixes these hydration mismatches on its own (often caused by browser extensions), so
// they are dropped here instead of being filed as errors no reader ever saw.
const RECOVERED_HYDRATION_CODES = /Minified React error #(418|421|422|423|425)\b/
function reportUnrecoverable(error) {
  const message = String(error?.message ?? error ?? '')
  if (RECOVERED_HYDRATION_CODES.test(message)) return
  console.error(error)
}

/**
 * Public pages are prerendered, so the app hydrates the HTML already on screen instead of
 * rebuilding it. The page's code chunk loads first: hydrating without it would swap the page
 * for the loading state. If the chunk fails, try once more, then reload the page (reloadOnce
 * stops loops).
 */
const container = document.getElementById('root')
const tree = (
  <StrictMode>
    <App />
  </StrictMode>
)

function hydrate() {
  hydrateRoot(container, tree, { onRecoverableError: reportUnrecoverable })
}

/**
 * Renders into a cleared container, used when the server HTML can no longer match what the
 * client would draw.
 */
function renderFromScratch() {
  container.replaceChildren()
  createRoot(container).render(tree)
}

async function bootHydrated() {
  const path = window.location.pathname
  try {
    await preloadRoute(path)
    hydrate()
    return
  } catch {
    // First try failed: wait a moment and try once more (a cold in-app browser cache recovers).
  }
  try {
    await new Promise((resolve) => setTimeout(resolve, 300))
    await preloadRoute(path)
    hydrate()
    return
  } catch {
    // Still failing: reload to get the current page. If reloadOnce refuses (a reload just
    // happened), render from scratch, which cannot mismatch.
    if (reloadOnce()) return
    renderFromScratch()
  }
}

if (container.hasChildNodes()) bootHydrated()
else renderFromScratch()
