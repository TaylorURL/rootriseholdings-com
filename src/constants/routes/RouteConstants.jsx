import { lazyRoute } from '../../services/routes/LazyRouteService.jsx'

// Every route loads its own code, the home page included; the home page's HTML preloads its
// chunk so a first visit doesn't wait for it.
export const HomeView = lazyRoute(() => import('../../views/marketing/HomeView'))
export const LoginView = lazyRoute(() => import('../../views/marketing/LoginView'))
export const PrivacyView = lazyRoute(() =>
  import('../../views/marketing/PrivacyView').then((m) => ({ default: m.PrivacyView }))
)
export const TermsView = lazyRoute(() =>
  import('../../views/marketing/TermsView').then((m) => ({ default: m.TermsView }))
)
export const ContactView = lazyRoute(() => import('../../views/marketing/ContactView'))

// The signed-in desk's guard, stores and frame load only under /app, so public pages skip them.
export const RequireAuth = lazyRoute(() => import('../../components/auth/RequireAuth'))
export const DeskProviders = lazyRoute(() => import('../../components/layout/DeskProviders'))
export const AppShell = lazyRoute(() => import('../../components/layout/AppShell'))

export const DashboardView = lazyRoute(() => import('../../views/dashboard/DashboardView'))
export const BriefingView = lazyRoute(() => import('../../views/briefings/BriefingView'))
export const JournalView = lazyRoute(() => import('../../views/journals/JournalView'))
export const MarketsView = lazyRoute(() => import('../../views/markets/MarketsView'))
export const SignalsView = lazyRoute(() => import('../../views/signals/SignalsView'))
export const DemoAccountView = lazyRoute(() => import('../../views/journals/DemoAccountView'))
export const InsightsView = lazyRoute(() => import('../../views/journals/InsightsView'))
export const AccountView = lazyRoute(() => import('../../views/accounts/AccountView'))
