import { lazyRoute } from '../../services/routes/LazyRouteService.jsx'

/**
 * Every route loads its own code, the brand page included. Keeping the home
 * page in the entry made every visitor to the terminal or the sign-in page
 * download it first; the home document preloads its chunk instead, so a first
 * visit fetches it alongside the entry rather than after it.
 */
export const HomeView = lazyRoute(() => import('../../views/marketing/HomeView'))
export const LoginView = lazyRoute(() => import('../../views/marketing/LoginView'))
export const PrivacyView = lazyRoute(() =>
  import('../../views/marketing/LegalView').then((m) => ({ default: m.PrivacyView }))
)
export const TermsView = lazyRoute(() =>
  import('../../views/marketing/LegalView').then((m) => ({ default: m.TermsView }))
)
export const ContactView = lazyRoute(() => import('../../views/marketing/ContactView'))

/**
 * The terminal's guard, its stores and its frame. None of them renders anywhere
 * but under /app; the frame carries the sidebar, the header and the desk rail
 * with it, and the stores carry the structure engine, the rule book and the
 * journal, so a reader on a public page pays for none of it.
 */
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
