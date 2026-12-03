import { cn } from '../../utils/styles/ClassNameUtility'
import Reveal from '../motion/Reveal'
import Eyebrow from './Eyebrow'

// The page column. Width and side padding live in CSS, so a section cannot set its own.
export function Container({ children, className }) {
  return <div className={cn('container-rail', className)}>{children}</div>
}

// The background a section asks for. `page` follows the reader's theme (the default). `band`
// is the contrast stripe, turned off on a dark page. `dark` and `paper` ignore the theme.
const GROUND_ATTR = {
  page: undefined,
  band: 'band',
  dark: 'dark',
  paper: 'paper',
}

// A full-width section: a hairline on top, a grid behind the content, and its background.
// Sections touch with no gap; the line and background change separate them.
export function Section({
  id,
  children,
  className,
  ground = 'page',
  grid = true,
  rule = true,
  defer = true,
}) {
  return (
    <section
      id={id}
      data-ground={GROUND_ATTR[ground]}
      className={cn(
        'relative overflow-hidden bg-bg py-20 text-text sm:py-28',
        rule && 'border-t border-border',
        defer && 'section-defer',
        className
      )}
    >
      {grid ? (
        <div className="grid-blueprint grid-fade absolute inset-0" aria-hidden="true" />
      ) : null}
      {rule ? (
        <div className="rule-accent absolute inset-x-0 top-0 h-px" aria-hidden="true" />
      ) : null}
      <Container className="relative">{children}</Container>
    </section>
  )
}

// A section's header: optional label, heading and side text, above one hairline.
export function SectionHeading({ eyebrow, title, description, meta, id, className }) {
  return (
    <Reveal>
      <header className={cn('mb-12 border-b border-border pb-8', className)}>
        {eyebrow ? <Eyebrow className="mb-4">{eyebrow}</Eyebrow> : null}
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <h2 id={id} className="t-h2 max-w-[18ch] text-text">
            {title}
          </h2>
          {meta ? <div className="shrink-0">{meta}</div> : null}
        </div>
        {description ? (
          <p className="t-lede mt-6 max-w-[58ch] text-text-muted">{description}</p>
        ) : null}
      </header>
    </Reveal>
  )
}
