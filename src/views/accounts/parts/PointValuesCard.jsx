import { useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, Save } from 'lucide-react'
import Card from '../../../components/ui/Card'
import { useJournal } from '../../../hooks/journals/useJournal'
import { TRADED_INSTRUMENTS } from '../../../constants/instruments/InstrumentConstants'
import { formatCt } from '../../../utils/time/DeskTimeUtility.js'
import { cn } from '../../../utils/styles/ClassNameUtility'
import AccountField from './AccountField'
import { focusFirstInvalid } from '../../../utils/forms/FormFocusUtility'
import {
  INPUT_CLASS,
  NUMERIC,
  SECONDARY_BUTTON,
  SMALL_BUTTON,
} from '../../../constants/ui/FormStyleConstants'

const POINT_VALUE_ERROR = 'Enter a dollars-per-point figure above zero, or clear the field.'

// Dollars per point, per instrument. Opens on the primaries and anything already set; the
// rest are one press away.
export default function PointValuesCard() {
  const { settings, updateSettings } = useJournal()
  const [values, setValues] = useState(() =>
    TRADED_INSTRUMENTS.reduce((map, meta) => {
      map[meta.symbol] = settings.pointValues[meta.symbol] ?? ''
      return map
    }, {})
  )
  const [errors, setErrors] = useState({})
  const [showAll, setShowAll] = useState(false)
  const [savedAt, setSavedAt] = useState(null)

  const shown = useMemo(
    () =>
      TRADED_INSTRUMENTS.filter(
        (meta) => showAll || meta.isPrimary || settings.pointValues[meta.symbol] != null
      ),
    [showAll, settings.pointValues]
  )
  const hidden = TRADED_INSTRUMENTS.length - shown.length

  const faultFor = (raw) => {
    if (raw === '') return null
    const parsed = Number(raw)
    return Number.isFinite(parsed) && parsed > 0 ? null : POINT_VALUE_ERROR
  }

  const save = (event) => {
    event.preventDefault()
    const faults = {}
    const pointValues = {}
    for (const [symbol, raw] of Object.entries(values)) {
      const fault = faultFor(raw)
      if (fault) faults[symbol] = fault
      else if (raw !== '') pointValues[symbol] = Number(raw)
    }
    setErrors(faults)
    if (Object.keys(faults).length > 0) {
      focusFirstInvalid(event.currentTarget)
      return
    }
    updateSettings({ pointValues })
    setSavedAt(new Date())
  }

  return (
    <Card
      title="Point Values"
      action={<span className="text-xs text-text-faint">Dollars per point, per 1.0 unit</span>}
    >
      <form onSubmit={save} noValidate className="space-y-3">
        <p className="max-w-[68ch] text-xs leading-relaxed text-text-faint">
          What one unit gains or loses per point on your platform. With it set, the trade form
          suggests a size from the risk percent; without it, risk is in dollars only.
        </p>
        <div className="grid grid-cols-2 gap-x-4 sm:grid-cols-3">
          {shown.map((meta) => (
            <AccountField
              key={meta.symbol}
              label={meta.displaySymbol}
              name={meta.symbol}
              error={errors[meta.symbol] ?? null}
            >
              {(id, aria) => (
                <input
                  id={id}
                  {...aria}
                  {...NUMERIC}
                  value={values[meta.symbol]}
                  onChange={(event) => {
                    const next = event.target.value.replace(/[,\s]/g, '')
                    setValues((previous) => ({ ...previous, [meta.symbol]: next }))
                    setSavedAt(null)
                  }}
                  onBlur={() =>
                    setErrors((previous) => ({
                      ...previous,
                      [meta.symbol]: faultFor(values[meta.symbol]),
                    }))
                  }
                  className={INPUT_CLASS}
                />
              )}
            </AccountField>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className={SECONDARY_BUTTON}>
            <Save className="h-4 w-4" aria-hidden="true" />
            Save Point Values
          </button>
          <button
            type="button"
            onClick={() => setShowAll((open) => !open)}
            aria-expanded={showAll}
            className={cn(SMALL_BUTTON, 'inline-flex items-center gap-1.5')}
          >
            {showAll ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {showAll ? 'Show Fewer' : `Show All Instruments (${hidden} More)`}
          </button>
          <span role="status" className="text-xs text-text-faint">
            {savedAt ? `Saved ${formatCt(savedAt, { timeStyle: 'short' })} CT.` : ''}
          </span>
        </div>
      </form>
    </Card>
  )
}
