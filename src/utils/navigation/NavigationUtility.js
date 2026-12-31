import { NAV_GROUPS } from '../../constants/navigation/NavigationConstants.js'

/** The same destinations flat, for anything that resolves a route to a label. */
const NAV_ITEMS = NAV_GROUPS.flatMap((group) => group.items)

export function titleForPath(pathname) {
  const match = NAV_ITEMS.find((item) =>
    item.end ? pathname === item.to : pathname.startsWith(item.to)
  )
  return match?.label ?? 'Dashboard'
}
