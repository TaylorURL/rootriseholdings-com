import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  startTransition,
} from 'react'

/**
 * The site theme. Saved to localStorage, falling back to the OS color-scheme setting on first
 * load. Sets `data-theme` on every `.ds-root` shell and on the page root.
 */
const STORAGE_KEY = 'rr.theme'
const THEMES = ['dark', 'light', 'gray']

const ThemeContext = createContext(null)

// No layout effect on the server (it would warn); in the browser it applies the theme before paint.
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

/** Resolve the initial theme: stored choice → OS preference → dark default. */
function readInitialTheme() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (THEMES.includes(stored)) return stored
  } catch {
    // Storage unavailable (private mode) — fall through to OS preference.
  }
  try {
    if (window.matchMedia('(prefers-color-scheme: light)').matches) return 'light'
  } catch {
    // matchMedia unavailable — fall through to default.
  }
  return 'dark'
}

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(readInitialTheme)
  // A prerendered page cannot know the reader's theme, so shells carry none until the app
  // runs. Until then the tokens come from the page root, set by the inline script in index.html.
  const [resolved, setResolved] = useState(false)

  // A transition, so this update cannot hit boundaries still hydrating, which would make React
  // throw away the server HTML and redraw it.
  useIsomorphicLayoutEffect(() => {
    startTransition(() => setResolved(true))
  }, [])

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    // The browser colors its own toolbar from this, so read the current theme's background.
    const ground = getComputedStyle(document.documentElement).getPropertyValue('--ds-bg').trim()
    if (ground)
      document.head.querySelector('meta[name="theme-color"]')?.setAttribute('content', ground)
    try {
      localStorage.setItem(STORAGE_KEY, theme)
    } catch {
      // Persisting is best-effort; the in-memory choice still applies.
    }
  }, [theme])

  const setTheme = useCallback((next) => {
    setThemeState(THEMES.includes(next) ? next : 'dark')
  }, [])

  /** Steps dark, light, gray, and back to dark. */
  const toggleTheme = useCallback(() => {
    setThemeState((current) => THEMES[(THEMES.indexOf(current) + 1) % THEMES.length])
  }, [])

  const value = useMemo(
    () => ({
      theme,
      isDark: theme === 'dark',
      setTheme,
      toggleTheme,
      /* What a shell puts on its own data-theme: nothing until the app runs. */
      shellTheme: resolved ? theme : undefined,
    }),
    [theme, resolved, setTheme, toggleTheme]
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('useTheme must be used within a ThemeProvider')
  return context
}
