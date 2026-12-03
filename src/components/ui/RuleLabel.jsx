import { cn } from '../../utils/styles/ClassNameUtility'
import { RULE_LABEL } from '../../constants/ui/TextStyleConstants'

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
