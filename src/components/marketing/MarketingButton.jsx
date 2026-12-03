import { forwardRef } from 'react'
import { Link } from 'react-router-dom'
import { cn } from '../../utils/styles/ClassNameUtility'

// Three levels told apart by background (filled, raised, bare), all the same shape so a row of
// mixed buttons still lines up.
const VARIANTS = {
  primary: 'btn-primary sheen-sweep',
  secondary: 'btn-secondary',
  quiet: 'btn-quiet',
}

const SIZES = {
  sm: 'h-9 min-h-0 px-3.5 text-[13px]',
  md: 'h-10 min-h-0 px-4 text-sm',
  lg: 'h-11 px-5 text-sm',
}

// Renders a router link, a plain link or a button, depending on whether `to` or `href` is given.
const MarketingButton = forwardRef(function MarketingButton(
  { as, to, href, variant = 'primary', size = 'md', className, children, ...props },
  ref
) {
  const classes = cn('btn press focus-ring', VARIANTS[variant], SIZES[size], className)

  if (to) {
    return (
      <Link ref={ref} to={to} className={classes} {...props}>
        {children}
      </Link>
    )
  }

  if (href) {
    return (
      <a ref={ref} href={href} className={classes} {...props}>
        {children}
      </a>
    )
  }

  const Tag = as ?? 'button'
  return (
    <Tag ref={ref} className={classes} {...props}>
      {children}
    </Tag>
  )
})

export default MarketingButton
