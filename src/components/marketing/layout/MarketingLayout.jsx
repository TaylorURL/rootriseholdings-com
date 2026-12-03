import { Suspense, useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import MarketingNav from './MarketingNav'
import MarketingFooter from './MarketingFooter'
import SkipLink from '../../layout/SkipLink'
import RoutePending from '../../layout/RoutePending'
import SplitRail from '@taylorurl/split-rail'
import { useTheme } from '../../../context/themes/ThemeContext'
import { useRouteFocus } from '../../../hooks/routes/useRouteFocus'

/** Scroll to the top on route change, or to the section a #hash names. */
function useScrollOnNavigate() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    if (hash) {
      const target = document.getElementById(hash.slice(1))
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' })
        return
      }
    }
    window.scrollTo(0, 0)
  }, [pathname, hash])
}

/**
 * The public site's frame: nav and footer around the current page, in the saved theme. Only the
 * strip above the nav takes space; the nav floats over each page's navy masthead.
 */
export default function MarketingLayout() {
  const { shellTheme } = useTheme()
  const mainRef = useRouteFocus()
  useScrollOnNavigate()

  return (
    <div className="ds-root flex min-h-dvh flex-col bg-bg" data-theme={shellTheme}>
      <SkipLink />
      <MarketingNav />
      <main
        id="main-content"
        ref={mainRef}
        tabIndex={-1}
        className="flex-1 pt-[var(--ds-rail-height)] outline-none"
      >
        <Suspense fallback={<RoutePending />}>
          <Outlet />
        </Suspense>
      </main>
      <MarketingFooter>
        <SplitRail />
      </MarketingFooter>
    </div>
  )
}
