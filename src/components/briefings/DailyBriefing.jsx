import { useState } from 'react'
import { Sunrise, Sunset, Clock, ChevronDown, ChevronUp, RefreshCw, PencilLine } from 'lucide-react'
import Badge from '../ui/Badge'
import { PANEL_TITLE } from '../../constants/ui/TextStyleConstants'
import { RuleLabel } from '../ui/RuleLabel'
import { cn } from '../../utils/styles/ClassNameUtility'
import { Skeleton, SkeletonText, SkeletonRegion } from '../ui/Skeleton'

const TONE_TO_VARIANT = {
  bullish: 'buy',
  bearish: 'sell',
  mixed: 'warning',
  neutral: 'neutral',
}

const EDITION_ICON = { morning: Sunrise, pm: Sunset }

const CONTROL =
  'press focus-ring inline-flex items-center gap-1.5 rounded-control bg-surface-2 px-2.5 py-1.5 text-xs font-medium text-text-muted shadow-[var(--ds-edge)] transition-colors duration-200 ease-out [@media(hover:hover)]:hover:text-text disabled:opacity-60'

function ToneBadge({ tone }) {
  const variant = TONE_TO_VARIANT[tone] ?? 'neutral'
  return <Badge variant={variant}>{tone[0].toUpperCase() + tone.slice(1)}</Badge>
}

/**
 * One briefing section, closed or open. Rows are separated by rules, not boxes. A closed row
 * shows the start of its text between the title and the tone, so the list can be scanned.
 */
function BriefingSection({ section, expanded, onToggle, onEditPlan }) {
  return (
    <li
      className={cn('border-b border-border last:border-b-0', section.unavailable && 'opacity-70')}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className={cn(
          'focus-ring-inset flex w-full items-center gap-4 px-4 py-3 text-left transition-colors duration-200 ease-out',
          expanded ? 'bg-surface-2' : '[@media(hover:hover)]:hover:bg-surface-2'
        )}
      >
        <span className="w-6 shrink-0 text-xs tabular-nums text-text-faint">
          {String(section.number).padStart(2, '0')}
        </span>
        <span className="min-w-0 flex-1 leading-tight lg:w-[13rem] lg:flex-none">
          <span className="block truncate text-[13px] font-medium text-text">{section.title}</span>
          <span className="block truncate text-xs text-text-faint">{section.subtitle}</span>
          {/* Below three columns there is no room beside the title, so the text moves under it. */}
          {/* Removed from the layout, not just hidden, so a hidden copy cannot leave a blank gap
              under an open section's heading. */}
          <span
            className={cn(
              'mt-0.5 block truncate text-xs text-text-muted lg:hidden',
              expanded && 'hidden'
            )}
          >
            {section.body}
          </span>
        </span>
        <span
          className={cn(
            'hidden min-w-0 flex-1 truncate text-[13px] text-text-muted transition-opacity duration-200 lg:block',
            expanded && 'opacity-0'
          )}
        >
          {section.body}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-2 lg:ml-0">
          {section.unavailable ? (
            <Badge variant="neutral">No Data</Badge>
          ) : (
            <ToneBadge tone={section.tone} />
          )}
          {expanded ? (
            <ChevronUp className="h-4 w-4 text-text-faint" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 text-text-faint" aria-hidden="true" />
          )}
        </span>
      </button>
      {expanded ? (
        <div className="space-y-3 border-t border-border px-4 py-4 pl-4 lg:pl-14">
          <p className="max-w-[78ch] text-[13px] leading-relaxed text-text-muted">{section.body}</p>
          {section.bullets.length > 0 ? (
            <ul className="grid gap-1.5 sm:grid-cols-2 xl:grid-cols-3">
              {section.bullets.map((bullet) => (
                <li
                  key={bullet}
                  className="flex items-start gap-2 rounded-sm bg-surface-2 px-2.5 py-1.5 text-xs tabular-nums leading-relaxed text-text"
                >
                  <span
                    className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[var(--ds-accent-fill)]"
                    aria-hidden="true"
                  />
                  {bullet}
                </li>
              ))}
            </ul>
          ) : null}
          {section.editable && onEditPlan ? (
            <button type="button" onClick={onEditPlan} className={CONTROL}>
              <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />
              Edit Day Plan
            </button>
          ) : null}
        </div>
      ) : null}
    </li>
  )
}

// The loading version of a closed section, sized to match it (16 px and 14 px bars, 6 px gap),
// so the list does not move when the briefing arrives.
function BriefingSectionSkeleton() {
  return (
    <li className="border-b border-border last:border-b-0">
      <div className="flex items-center gap-4 px-4 py-3">
        <Skeleton className="h-3.5 w-6 rounded-sm" />
        <div className="min-w-0 flex-1 space-y-1.5 lg:w-[13rem] lg:flex-none">
          <Skeleton className="h-4 w-32 rounded-sm" />
          <Skeleton className="h-3.5 w-40 rounded-sm" />
        </div>
        <Skeleton className="hidden h-4 flex-1 rounded-sm lg:block" />
        <Skeleton className="ml-auto h-[18px] w-16 rounded-sm lg:ml-0" />
      </div>
    </li>
  )
}

/**
 * The briefing (see BriefingUtility), or its loading state. Both share one frame, so only the
 * contents change when the data arrives.
 *
 * @param {object} props
 * @param {object} [props.briefing] - composed briefing; omit while loading
 * @param {boolean} [props.loading=false] - render the pending state
 * @param {'full'|'compact'} [props.variant='full']
 * @param {boolean} [props.refreshing]
 * @param {() => void} [props.onRefresh]
 * @param {() => void} [props.onEditPlan]
 */
export default function DailyBriefing({
  briefing,
  loading = false,
  variant = 'full',
  refreshing = false,
  onRefresh,
  onEditPlan,
}) {
  // Every section starts closed, matching the loading state's nine rows; Expand All opens them.
  const [expanded, setExpanded] = useState(() => new Set())

  const sectionCount = variant === 'compact' ? 4 : 9

  if (loading || !briefing) {
    return (
      <section className="panel-static overflow-hidden">
        <header className="flex items-center gap-3 px-5 pb-2 pt-5">
          <Sunrise className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
          <h2 className={PANEL_TITLE}>Daily Briefing</h2>
          <Skeleton className="h-[18px] w-20 rounded-sm" />
          <div className="min-w-2 flex-1" />
          <Skeleton className="h-[30px] w-24 rounded-control" />
        </header>
        <SkeletonRegion label="Composing the current briefing edition">
          <div className="border-b border-border px-4 py-4">
            <div className="flex h-4 items-center justify-between gap-3">
              <RuleLabel>30-Second Take</RuleLabel>
              <Skeleton className="hidden h-3.5 w-28 rounded-sm sm:block" />
            </div>
            <SkeletonText lines={2} className="mt-2 min-h-[46px] max-w-[78ch]" />
          </div>
          <ul>
            {Array.from({ length: sectionCount }, (_, index) => (
              <BriefingSectionSkeleton key={index} />
            ))}
          </ul>
        </SkeletonRegion>
      </section>
    )
  }

  const EditionIcon = EDITION_ICON[briefing.edition] ?? Sunrise
  const sections = variant === 'compact' ? briefing.sections.slice(0, 4) : briefing.sections
  const allOpen = sections.length > 0 && sections.every((section) => expanded.has(section.id))

  const toggle = (id) =>
    setExpanded((previous) => {
      const next = new Set(previous)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })

  const toggleAll = () =>
    setExpanded(allOpen ? new Set() : new Set(sections.map((section) => section.id)))

  return (
    <section className="panel-static overflow-hidden">
      <header className="content-enter flex flex-wrap items-center gap-x-3 gap-y-2 px-5 pb-2 pt-5">
        <EditionIcon className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
        <h2 className={PANEL_TITLE}>Daily Briefing</h2>
        <span className="chip-static">{briefing.editionLabel}</span>
        <div className="min-w-2 flex-1" />
        <span className="hidden items-center gap-1.5 text-xs text-text-faint sm:inline-flex">
          <Clock className="h-3 w-3" aria-hidden="true" />
          Next: {briefing.nextEditionLabel}
        </span>
        {/* Below sm the buttons show icons only (the accessible name carries the label), and
            the pair wraps together. */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={toggleAll}
            aria-expanded={allOpen}
            aria-label={allOpen ? 'Collapse all sections' : 'Expand all sections'}
            className={CONTROL}
          >
            {allOpen ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{allOpen ? 'Collapse All' : 'Expand All'}</span>
          </button>
          {onRefresh ? (
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              aria-label={refreshing ? 'Refreshing the briefing' : 'Refresh the briefing'}
              className={CONTROL}
            >
              <RefreshCw
                className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">{refreshing ? 'Refreshing' : 'Refresh'}</span>
            </button>
          ) : null}
        </div>
      </header>

      <div className="content-enter border-b border-border px-4 py-4">
        {/* One line tall, so the summary starts in the same place with or without a timestamp. */}
        <div className="flex h-4 items-center justify-between gap-3">
          <RuleLabel>30-Second Take</RuleLabel>
          <span className="hidden whitespace-nowrap text-xs tabular-nums text-text-faint sm:inline">
            Generated {briefing.generatedAtLabel}
          </span>
        </div>
        {/* Two lines tall, so the list starts in the same place for a one- or two-line summary. */}
        <p className="mt-2 min-h-[46px] max-w-[78ch] text-[13px] leading-relaxed text-text">
          {briefing.executiveSummary}
        </p>
      </div>

      <ul className="content-enter">
        {sections.map((section) => (
          <BriefingSection
            key={section.id}
            section={section}
            expanded={expanded.has(section.id)}
            onToggle={() => toggle(section.id)}
            onEditPlan={section.editable ? onEditPlan : undefined}
          />
        ))}
      </ul>

      {variant === 'compact' ? (
        <p className="border-t border-border px-4 py-2.5 text-xs text-text-faint">
          Showing 4 of 9 sections. The Briefing tab carries the full read.
        </p>
      ) : null}
    </section>
  )
}
