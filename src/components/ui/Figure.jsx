import { cn } from '../../utils/styles/ClassNameUtility'
import { RULE_LABEL } from '../../constants/ui/TextStyleConstants'

/**
 * One figure: a small quiet label above a tabular value, so a column lines up on the decimal.
 *
 * @param {object} props
 * @param {React.ReactNode} props.label - in Title Case
 * @param {React.ReactNode} props.value
 * @param {string} [props.tone] - a text colour class for the value
 * @param {React.ReactNode} [props.note] - what the value is measured against
 * @param {string} [props.title] - what an abbreviated label stands for, on hover
 * @param {'md'|'lg'} [props.size='md'] - lg is the headline strip a page opens on
 * @param {string} [props.className]
 */
export function Figure({ label, value, tone, note, title, size = 'md', className }) {
  const large = size === 'lg'
  return (
    <div
      className={cn(
        'bg-surface shadow-[0_0_0_1px_var(--ds-border)]',
        large ? 'px-5 py-3.5' : 'px-4 py-2.5',
        className
      )}
    >
      <dt className={cn(RULE_LABEL, 'truncate')} title={title}>
        {label}
      </dt>
      <dd
        className={cn(
          'truncate font-semibold tabular-nums text-text',
          large ? 'mt-1.5 text-[22px] leading-7 tracking-tight' : 'mt-0.5 text-[15px] leading-6',
          tone
        )}
      >
        {value}
      </dd>
      {note ? (
        <dd className={cn('truncate text-xs text-text-faint', large && 'mt-1')}>{note}</dd>
      ) : null}
    </div>
  )
}
