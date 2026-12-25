import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Save } from 'lucide-react'
import Card from '../../../components/ui/Card'
import { useJournal } from '../../../hooks/journals/useJournal'
import { closedTrades } from '../../../utils/journals/JournalStatsUtility.js'
import { formatCurrency } from '../../../utils/formatting/FormatUtility'
import { formatCt } from '../../../utils/time/DeskTimeUtility.js'
import AccountField from './AccountField'
import { focusFirstInvalid } from '../../../utils/forms/FormFocusUtility'
import { INPUT_CLASS, NUMERIC, PRIMARY_BUTTON } from '../../../constants/ui/FormStyleConstants'

const EQUITY_ERROR = 'Enter a starting equity above zero.'

export default function EquityCard() {
  const { settings, equity, updateSettings, trades } = useJournal()
  const { hash } = useLocation()
  const [value, setValue] = useState(settings.startingEquity ?? '')
  const [error, setError] = useState(null)
  const [savedAt, setSavedAt] = useState(null)
  const inputRef = useRef(null)
  const realized = useMemo(
    () => closedTrades(trades).reduce((sum, trade) => sum + (trade.pnl ?? 0), 0),
    [trades]
  )

  // Someone sent here to set the equity lands on that field.
  useEffect(() => {
    if (hash !== '#equity') return undefined
    const timer = setTimeout(() => inputRef.current?.focus(), 60)
    return () => clearTimeout(timer)
  }, [hash])

  const validate = (raw) => {
    const parsed = Number(raw)
    return raw !== '' && Number.isFinite(parsed) && parsed > 0 ? null : EQUITY_ERROR
  }

  const save = (event) => {
    event.preventDefault()
    const fault = validate(value)
    setError(fault)
    if (fault) {
      focusFirstInvalid(event.currentTarget)
      return
    }
    updateSettings({ startingEquity: Number(value) })
    setSavedAt(new Date())
  }

  return (
    <Card title="Account Equity">
      <form onSubmit={save} noValidate className="space-y-3">
        <AccountField
          label="Starting Equity (USD)"
          required
          name="startingEquity"
          error={error}
          hint="The balance the account started with. Realized results are added on top."
        >
          {(id, aria) => (
            <input
              id={id}
              ref={inputRef}
              {...aria}
              {...NUMERIC}
              value={value}
              onChange={(event) => {
                setValue(event.target.value.replace(/[,\s]/g, ''))
                setSavedAt(null)
              }}
              onBlur={() => setError(value === '' ? null : validate(value))}
              className={INPUT_CLASS}
            />
          )}
        </AccountField>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div className="bg-surface-2/40 rounded-control border border-border px-3 py-2">
            <p className="text-xs text-text-faint">Realized P&L</p>
            <p className="tabular-nums text-text">{formatCurrency(realized, { signed: true })}</p>
          </div>
          <div className="bg-surface-2/40 rounded-control border border-border px-3 py-2">
            <p className="text-xs text-text-faint">Current Equity</p>
            <p className="tabular-nums text-text">
              {equity != null ? formatCurrency(equity) : 'Not set'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button type="submit" className={PRIMARY_BUTTON}>
            <Save className="h-4 w-4" aria-hidden="true" />
            Save Equity
          </button>
          <span role="status" className="text-xs text-text-faint">
            {savedAt ? `Saved ${formatCt(savedAt, { timeStyle: 'short' })} CT.` : ''}
          </span>
        </div>
        <p className="max-w-[72ch] text-xs leading-relaxed text-text-faint">
          Risk math sizes every trade from this number plus realized results.
        </p>
      </form>
    </Card>
  )
}
