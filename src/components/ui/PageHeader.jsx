import { useLocation } from 'react-router-dom'
import { titleForPath } from '../../constants/navigation/NavigationConstants'
import { cn } from '../../utils/styles/ClassNameUtility'

// The top of a page. The heading shows only when it says something the top bar doesn't,
// so the same word isn't shown twice.
export default function PageHeader({ title, subtitle, action, className }) {
  const { pathname } = useLocation()
  const barTitle = titleForPath(pathname)
  const ownTitle = typeof title === 'string' && title.trim() === barTitle ? null : title

  return (
    <div className={cn('flex flex-wrap items-end justify-between gap-x-6 gap-y-2', className)}>
      <div className="flex min-w-0 flex-col gap-1">
        {ownTitle ? (
          <h2 className="text-lg font-semibold tracking-tight text-text">{ownTitle}</h2>
        ) : null}
        {subtitle ? <p className="text-[13px] text-text-muted">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  )
}
