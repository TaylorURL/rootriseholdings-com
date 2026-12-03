import {
  HomeView,
  LoginView,
  PrivacyView,
  TermsView,
  ContactView,
} from '../../constants/routes/RouteConstants.jsx'

/**
 * The route component each written-out document needs in hand before the app
 * adopts its markup.
 */
const PRELOAD = {
  '/': HomeView,
  '/login': LoginView,
  '/privacy': PrivacyView,
  '/terms': TermsView,
  '/contact': ContactView,
}

/** Loads the code for a path, where that path is one written out at build time. */
export function preloadRoute(pathname) {
  const route = PRELOAD[pathname]
  return route ? route.preload() : Promise.resolve()
}
