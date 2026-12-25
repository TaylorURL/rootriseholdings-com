import { useId } from 'react'
import { OctagonAlert } from 'lucide-react'
import { cn } from '../../../utils/styles/ClassNameUtility'

/**
 * The space under the control keeps its height for an error, a hint or nothing, so the form
 * never jumps. `name` lets a failed submit focus the first bad field.
 *
 * @param {object} props
 * @param {string} props.label
 * @param {boolean} [props.required] - marks the label and the control
 * @param {string|null} [props.error] - what is wrong and what to do about it
 * @param {string} [props.hint] - what the field is for, shown until an error replaces it
 * @param {string} [props.name] - stamped on the control as data-field
 * @param {(id: string, aria: object) => React.ReactNode} props.children - gets id and aria props
 */
export default function AccountField({
  label,
  required = false,
  error = null,
  hint,
  name,
  children,
}) {
  const id = useId()
  const messageId = `${id}-message`
  const aria = {
    'data-field': name,
    'aria-required': required || undefined,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error || hint ? messageId : undefined,
  }
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-text">
        {label}
        {required && (
          <span aria-hidden="true" className="ml-1 text-accent-bright">
            *
          </span>
        )}
      </label>
      {children(id, aria)}
      <p
        id={messageId}
        role={error ? 'alert' : undefined}
        className={cn(
          'flex min-h-4 items-start gap-1.5 pt-1 text-xs leading-relaxed',
          error ? 'text-danger' : 'text-text-faint'
        )}
      >
        {error ? (
          <>
            <OctagonAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {error}
          </>
        ) : (
          (hint ?? '')
        )}
      </p>
    </div>
  )
}
