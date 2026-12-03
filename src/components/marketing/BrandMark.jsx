import { cn } from '../../utils/styles/ClassNameUtility'
import { PRODUCT } from '../../constants/brand/BrandConstants'

const SIZES = {
  sm: { box: 'h-7 w-7 rounded-sm', word: 'text-[14px]' },
  md: { box: 'h-8 w-8 rounded-control', word: 'text-[15px]' },
  lg: { box: 'h-10 w-10 rounded-control', word: 'text-[17px]' },
}

// The mark: rising higher lows with the break above the last high. Drawn, not lettered, so it
// stays legible at favicon size.
function Glyph() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="h-[62%] w-[62%]">
      <path
        d="M3 19.5 8 14l3.5 3.5L21 8"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M15 7.4h6v6"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

// The logo and, where there's room, the wordmark. The glyph is cut out of the accent tile so it
// reads the same on every background.
export default function BrandMark({ size = 'md', showWordmark = true, className }) {
  const step = SIZES[size] ?? SIZES.md

  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <span
        className={cn(
          'accent-face flex shrink-0 items-center justify-center text-on-accent',
          step.box
        )}
      >
        <Glyph />
      </span>
      {showWordmark ? (
        <span className={cn('font-semibold tracking-tight text-text', step.word)}>
          {PRODUCT.name}
        </span>
      ) : null}
    </span>
  )
}
