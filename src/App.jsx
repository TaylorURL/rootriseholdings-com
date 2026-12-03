import { Suspense, useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { AuthProvider } from './context/auth/AuthContext'
import { ThemeProvider } from './context/themes/ThemeContext'
import MarketingLayout from './components/marketing/layout/MarketingLayout'
import ClickRipple from './components/ui/ClickRipple'
import RoutePending from './components/layout/RoutePending'
import { ChunkErrorBoundary } from './services/routes/LazyRouteService.jsx'
import { useRouteMeta } from './hooks/routes/useRouteMeta.js'
import {
  HomeView,
  LoginView,
  PrivacyView,
  TermsView,
  ContactView,
  RequireAuth,
  DeskProviders,
  AppShell,
  DashboardView,
  BriefingView,
  JournalView,
  MarketsView,
  SignalsView,
  DemoAccountView,
  InsightsView,
  AccountView,
} from './constants/routes/RouteConstants.jsx'

/**
 * Every route change opens at the top of the page. A jump to a #hash is left
 * alone - MarketingLayout owns scrolling to the section the hash names.
 */
function ScrollToTop() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    if (!hash) window.scrollTo(0, 0)
  }, [pathname, hash])
  return null
}

/** Keeps the document head describing the route on screen. */
function RouteHead() {
  useRouteMeta()
  return null
}

export function AppRoutes() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ClickRipple />
        <ScrollToTop />
        <RouteHead />
        <ChunkErrorBoundary>
          <Suspense fallback={<RoutePending />}>
            <Routes>
              <Route element={<MarketingLayout />}>
                <Route index element={<HomeView />} />
                <Route path="privacy" element={<PrivacyView />} />
                <Route path="terms" element={<TermsView />} />
                <Route path="contact" element={<ContactView />} />
              </Route>

              <Route path="login" element={<LoginView />} />

              <Route element={<RequireAuth />}>
                <Route
                  path="app"
                  element={
                    <DeskProviders>
                      <AppShell />
                    </DeskProviders>
                  }
                >
                  <Route index element={<DashboardView />} />
                  <Route path="briefing" element={<BriefingView />} />
                  <Route path="journal" element={<JournalView />} />
                  <Route path="markets" element={<MarketsView />} />
                  <Route path="signals" element={<SignalsView />} />
                  <Route path="demo" element={<DemoAccountView />} />
                  <Route path="insights" element={<InsightsView />} />
                  <Route path="account" element={<AccountView />} />
                  <Route path="positions" element={<Navigate to="/app/journal" replace />} />
                  <Route path="history" element={<Navigate to="/app/journal" replace />} />
                </Route>
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </ChunkErrorBoundary>
      </AuthProvider>
    </ThemeProvider>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  )
}
