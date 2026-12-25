/** Moves focus to the first control a failed submit marked invalid. */
export function focusFirstInvalid(form) {
  requestAnimationFrame(() => {
    form?.querySelector('[aria-invalid="true"]')?.focus()
  })
}
