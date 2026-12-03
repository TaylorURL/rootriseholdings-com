import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { useLocation } from 'react-router-dom'
import {
  hasStoredSession,
  isSessionKey,
  loadSupabase,
} from '../../services/supabase/SupabaseService'

/**
 * Sign-in state for the terminal, backed by Supabase auth. Sign-up is email and password only
 * (no confirmation mail), so an account works as soon as it is made. Components read
 * `session`, `user` and `isAuthenticated` and never touch the provider.
 */
const AuthContext = createContext(null)

/** What the interface shows instead of the provider's own wording. */
const MESSAGES = {
  invalid_credentials: 'That email and password do not match an account.',
  user_already_exists: 'An account already exists for that email. Sign in instead.',
  email_address_invalid: 'That email address was rejected. Try another.',
  weak_password: 'Choose a password of at least 8 characters.',
  over_request_rate_limit: 'Too many attempts. Wait a moment and try again.',
  no_session: 'The account was created but could not be signed in. Try signing in with it.',
}

// Sign-up errors carry a code and sign-in errors only a sentence, so both are matched;
// anything unknown still gets a true message.
const MESSAGE_BY_PROVIDER_TEXT = {
  'invalid login credentials': MESSAGES.invalid_credentials,
  'user already registered': MESSAGES.user_already_exists,
}

function toMessage(error) {
  if (!error) return null
  const byCode = MESSAGES[error.code]
  if (byCode) return byCode
  const byText = MESSAGE_BY_PROVIDER_TEXT[error.message?.trim().toLowerCase()]
  if (byText) return byText
  return error.message ?? 'Something went wrong. Try again.'
}

/** How long a call to the provider is given before it is reported unreachable. */
const CALL_TIMEOUT_MS = 15_000

// Without a time limit, a network that swallows the request leaves the form spinning forever.
async function withTimeout(promise) {
  let timer
  const timeout = new Promise((resolve) => {
    timer = setTimeout(
      () =>
        resolve({
          error: {
            message: 'Could not reach the account service. Check the connection and try again.',
          },
        }),
      CALL_TIMEOUT_MS
    )
  })
  try {
    return await Promise.race([promise, timeout])
  } finally {
    clearTimeout(timer)
  }
}

// The signed-in user from verified claims. A stored token can be edited, so decisions use this.
async function readIdentity(supabase) {
  const { data, error } = await supabase.auth.getClaims()
  if (error || !data?.claims) return null
  return { id: data.claims.sub, email: data.claims.email ?? null }
}

export function AuthProvider({ children }) {
  const [identity, setIdentity] = useState(null)
  const [loading, setLoading] = useState(true)
  const { pathname } = useLocation()

  // The terminal and the sign-in page verify with the provider; public pages trust storage,
  // since they only use it for one button label.
  const mustVerify = pathname === '/login' || pathname.startsWith('/app')

  useEffect(() => {
    let active = true
    let unsubscribe = null

    // Loaded on demand, so its 200 KB stay out of the entry bundle, and a visitor who never
    // signed in on a public page never downloads it.
    const attach = async () => {
      const supabase = await loadSupabase()
      if (!active || unsubscribe) return

      // Wrapped in a transition so a warm session's update cannot hit a boundary still hydrating,
      // which would throw away the server markup (ThemeContext does the same).
      const settle = () =>
        readIdentity(supabase).then((next) => {
          if (!active) return
          startTransition(() => {
            setIdentity(next)
            setLoading(false)
          })
        })

      settle()

      // Token refresh, sign-out in another tab, or sign-in here: each re-reads the claims.
      const { data: subscription } = supabase.auth.onAuthStateChange(() => {
        settle()
      })
      unsubscribe = () => subscription.subscription.unsubscribe()
    }

    if (mustVerify || hasStoredSession()) attach()
    else startTransition(() => setLoading(false))

    // Picks up a sign-in made in another tab.
    const onStorage = (event) => {
      if (isSessionKey(event.key)) attach()
    }
    window.addEventListener('storage', onStorage)

    return () => {
      active = false
      window.removeEventListener('storage', onStorage)
      if (unsubscribe) unsubscribe()
    }
  }, [mustVerify])

  const signIn = useCallback(async (email, password) => {
    const supabase = await loadSupabase()
    const { data, error } = await withTimeout(supabase.auth.signInWithPassword({ email, password }))
    if (error) return { error: toMessage(error) }
    return { session: data?.session }
  }, [])

  /**
   * Creates the account and signs it in. A user with no session means only the sign-in failed,
   * so it is reported as "try again", not as a failed sign-up.
   */
  const signUp = useCallback(async (email, password) => {
    const supabase = await loadSupabase()
    const { data, error } = await withTimeout(supabase.auth.signUp({ email, password }))
    if (error) return { error: toMessage(error) }
    if (!data?.session) return { error: MESSAGES.no_session }
    return { session: data.session }
  }, [])

  const signOut = useCallback(async () => {
    const supabase = await loadSupabase()
    await supabase.auth.signOut()
    setIdentity(null)
  }, [])

  const value = useMemo(
    () => ({
      user: identity,
      email: identity?.email ?? null,
      isAuthenticated: Boolean(identity),
      loading,
      signIn,
      signUp,
      signOut,
    }),
    [identity, loading, signIn, signUp, signOut]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within an AuthProvider')
  return context
}
