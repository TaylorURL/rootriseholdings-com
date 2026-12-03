/**
 * The Supabase client. The URL and publishable key are meant to be public (row-level security
 * protects the data) and default to the project's values, so the app runs with no `.env`.
 * Loaded on demand, so its 100 KB stays out of the entry bundle.
 */
const SUPABASE_URL =
  import.meta.env?.VITE_SUPABASE_URL ?? 'https://pwvlzopjbuwsaaqtnrkc.supabase.co'
const SUPABASE_KEY =
  import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_AtOdWJ6Paou2XCHkntZj3w_ugZRgJn2'

/** The shape of the key the client persists a session under. */
const SESSION_PREFIX = 'sb-'
const SESSION_SUFFIX = '-auth-token'

/** Whether a storage key is the one the client keeps a session in. */
export function isSessionKey(key) {
  return Boolean(key) && key.startsWith(SESSION_PREFIX) && key.endsWith(SESSION_SUFFIX)
}

// True when this browser has a stored session. Without one there is nothing to check, so
// the provider's code is never downloaded.
export function hasStoredSession() {
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      if (isSessionKey(localStorage.key(index))) return true
    }
  } catch {
    // Unreadable storage carries no session.
  }
  return false
}

let client = null

/**
 * The one client, created on the first ask and handed to every one after it.
 *
 * @returns {Promise<import('@supabase/supabase-js').SupabaseClient>}
 */
export function loadSupabase() {
  if (!client) {
    client = import('@supabase/supabase-js').then(({ createClient }) =>
      createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: {
          // Kept in browser storage and refreshed, so closing the tab keeps the reader signed in.
          persistSession: true,
          autoRefreshToken: true,
          // No email link ever lands here, so there is nothing in the URL to read.
          detectSessionInUrl: false,
        },
      })
    )
  }
  return client
}
