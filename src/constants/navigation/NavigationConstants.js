import {
  LayoutDashboard,
  Newspaper,
  NotebookPen,
  Radio,
  TrendingUp,
  Lightbulb,
  User,
  Wallet,
} from 'lucide-react'

// The main menu, grouped in the order a session uses it: read the day, work it, then review it.
export const NAV_GROUPS = [
  {
    heading: 'Read',
    items: [
      { to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true },
      { to: '/app/briefing', label: 'Briefing', icon: Newspaper },
    ],
  },
  {
    heading: 'Work',
    items: [
      { to: '/app/markets', label: 'Markets', icon: TrendingUp },
      { to: '/app/signals', label: 'Signals', icon: Radio },
      { to: '/app/journal', label: 'Journal', icon: NotebookPen },
    ],
  },
  {
    heading: 'Account For',
    items: [
      { to: '/app/demo', label: 'Demo Account', icon: Wallet },
      { to: '/app/insights', label: 'Insights', icon: Lightbulb },
      { to: '/app/account', label: 'Account', icon: User },
    ],
  },
]

/** The same destinations flat, for anything that resolves a route to a label. */
const NAV_ITEMS = NAV_GROUPS.flatMap((group) => group.items)

export function titleForPath(pathname) {
  const match = NAV_ITEMS.find((item) =>
    item.end ? pathname === item.to : pathname.startsWith(item.to)
  )
  return match?.label ?? 'Dashboard'
}
