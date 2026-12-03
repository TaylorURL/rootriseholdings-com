import { cn } from '../../utils/styles/ClassNameUtility'

/**
 * The style for every label in the terminal: body font, 12 px, muted ink, Title Case.
 * The class is for elements that already exist (a table head, a term); the component is for
 * the rest.
 */
export const RULE_LABEL = 'text-xs leading-4 text-text-muted'

// A panel title sits one step above its figures (15 px, semibold, full ink), so it never
// reads quieter than the numbers under it.
export const PANEL_TITLE = 'text-sm font-semibold leading-5 text-text'

/**
 * @param {object} props
 * @param {React.ReactNode} props.children - the label, in Title Case
 * @param {string} [props.title] - what an abbreviation stands for, on hover
 * @param {'p'|'h2'|'h3'|'dt'|'span'} [props.as='p']
 * @param {string} [props.className]
 */
export function RuleLabel({ children, title, as: Tag = 'p', className }) {
  return (
    <Tag className={cn(RULE_LABEL, className)} title={title}>
      {children}
    </Tag>
  )
}

/**
 * A row of labelled figures with hairlines between them. auto-fit sizes the row to its
 * column, not the window. Each figure draws its own ring, so empty grid cells stay blank.
 */
export function FigureRow({ children, min = '6.5rem', className }) {
  return (
    <dl
      className={cn('grid overflow-hidden rounded-card shadow-[var(--ds-edge)]', className)}
      style={{ gridTemplateColumns: `repeat(auto-fit, minmax(${min}, 1fr))` }}
    >
      {children}
    </dl>
  )
}

/**
 * One figure: a small quiet label above a tabular value, so a column lines up on the decimal.
 *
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
