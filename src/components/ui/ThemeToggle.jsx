import { Moon, Sun, SunMoon } from 'lucide-react'
import { useTheme } from '../../context/themes/ThemeContext'
import { cn } from '../../utils/styles/ClassNameUtility'

// The icon shows the theme the next press switches to.
const NEXT = {
  dark: { icon: Sun, label: 'Switch to the light theme' },
  light: { icon: SunMoon, label: 'Switch to the gray theme' },
  gray: { icon: Moon, label: 'Switch to the dark theme' },
}

/**
 * Steps through the dark, light and gray themes, saved in the theme context.
 *
 *
 * @param {object} props
 * @param {string} [props.className] - extra classes on the button
 */
export default function ThemeToggle({ className }) {
  const { theme, toggleTheme } = useTheme()
  const next = NEXT[theme] ?? NEXT.dark
  const Icon = next.icon
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={next.label}
      className={cn(
        'press focus-ring flex h-8 w-8 items-center justify-center rounded-control border border-border text-text-muted transition-colors duration-200 ease-out [@media(hover:hover)]:hover:bg-[var(--ds-neutral-soft)] [@media(hover:hover)]:hover:text-text',
        className
      )}
    >
      <Icon className="h-4 w-4" />
    </button>
  )
}
