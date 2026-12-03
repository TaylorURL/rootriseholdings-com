import { cn } from '../../utils/styles/ClassNameUtility'

// The small label over a heading. Use it sparingly, or it becomes a second set of headings.
export default function Eyebrow({ children, accent = false, className }) {
  return <span className={cn('eyebrow', accent && 'eyebrow-accent', className)}>{children}</span>
}
