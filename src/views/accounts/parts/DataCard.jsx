import { useState } from 'react'
import { CHART_CREDIT } from '../../../constants/brand/BrandConstants'
import { ChevronDown, ChevronUp } from 'lucide-react'
import Card from '../../../components/ui/Card'
import Badge from '../../../components/ui/Badge'
import { INSTRUMENTS } from '../../../constants/instruments/InstrumentConstants'
import { formatCt } from '../../../utils/time/DeskTimeUtility.js'
import { useInstrumentQuotes } from '../../../hooks/markets/useInstrumentQuotes.js'
import { cn } from '../../../utils/styles/ClassNameUtility'
import { SMALL_BUTTON } from '../../../constants/ui/FormStyleConstants'

// The feeds: one summary line, with the per-instrument list behind a press.
export default function DataCard() {
  const { quotes, at, loading } = useInstrumentQuotes()
  const [open, setOpen] = useState(false)
  const venues = [...new Set(quotes.map((quote) => quote.exchange).filter(Boolean))]
  const missing = INSTRUMENTS.filter(
    (meta) => !quotes.some((entry) => entry.symbol === meta.symbol)
  )

  return (
    <Card
      title="Data Feeds"
      action={
        at ? (
          <span className="text-xs text-text-faint">
            Last read {formatCt(at, { timeStyle: 'medium' })}
          </span>
        ) : null
      }
    >
      <p className="text-sm text-text">
        {loading && quotes.length === 0
          ? 'Reading the feed.'
          : `${quotes.length} of ${INSTRUMENTS.length} instruments priced${
              venues.length ? `, from ${venues.join(', ')}` : ''
            }.`}
      </p>
      {missing.length > 0 && !loading ? (
        <p className="mt-1 text-xs text-text-faint">
          No feed for {missing.map((meta) => meta.displaySymbol).join(', ')}.
        </p>
      ) : null}
      <p className="mt-3 max-w-[68ch] text-xs leading-relaxed text-text-faint">
        Prices reach the desk through this site&rsquo;s own origin, and no reader account, key or
        subscription sits in that path. Index and FX quotes carry the venue&rsquo;s own delay, so
        confirm a level on the execution platform before working it. An instrument no feed can serve
        reads as No Feed rather than falling back to a number.
      </p>
      <p className="mt-2 max-w-[68ch] text-xs leading-relaxed text-text-faint">
        {CHART_CREDIT.notice.replace(/\.$/, '')}, used under the Apache 2.0 licence.{' '}
        <a
          href={CHART_CREDIT.href}
          target="_blank"
          rel="noreferrer noopener"
          className="focus-ring rounded-sm underline underline-offset-2 transition-colors [@media(hover:hover)]:hover:text-text"
        >
          tradingview.com
        </a>
      </p>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className={cn(SMALL_BUTTON, 'mt-3 inline-flex items-center gap-1.5')}
      >
        {open ? (
          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {open ? 'Hide Instruments' : 'Show All Instruments'}
      </button>
      {open ? (
        <ul className="mt-3 space-y-2 border-t border-border pt-3 text-sm">
          {INSTRUMENTS.map((meta) => {
            const quote = quotes.find((entry) => entry.symbol === meta.symbol)
            return (
              <li key={meta.symbol} className="flex items-center justify-between gap-3">
                <span className="text-text-muted">
                  {meta.displaySymbol}
                  <span className="ml-2 text-xs tabular-nums text-text-faint">
                    {meta.providerSymbol}
                  </span>
                </span>
                <Badge variant={quote ? 'positive' : 'warning'}>
                  {quote?.exchange ?? 'No Feed'}
                </Badge>
              </li>
            )
          })}
          <li className="flex items-center justify-between gap-3 border-t border-border pt-3">
            <span className="text-text-muted">Economic Calendar</span>
            <Badge variant="neutral">Weekly Feed</Badge>
          </li>
        </ul>
      ) : null}
    </Card>
  )
}
