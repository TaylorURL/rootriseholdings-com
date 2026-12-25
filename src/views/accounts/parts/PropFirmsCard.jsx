import { useState } from 'react'
import { Save, Trash2, Undo2 } from 'lucide-react'
import Card from '../../../components/ui/Card'
import Badge from '../../../components/ui/Badge'
import Select from '../../../components/ui/Select'
import { useJournal } from '../../../hooks/journals/useJournal'
import { formatCurrency } from '../../../utils/formatting/FormatUtility'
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
import {
  FIRM_FIELD_LABELS,
  emptyFirm,
  firmFaults,
} from '../../../utils/journals/PropFirmDraftUtility'

/** A stored day key as a reader writes the date. */
function formatDay(key) {
  return formatCt(`${key}T12:00:00-05:00`, { dateStyle: 'medium' })
}

export default function PropFirmsCard() {
  const { settings, saveFirm, removeFirm, updateSettings } = useJournal()
  const [draft, setDraft] = useState(emptyFirm)
  const [errors, setErrors] = useState({})
  const [confirmingId, setConfirmingId] = useState(null)
  const [removed, setRemoved] = useState(null)

  const update = (field) => (event) => {
    const raw = event?.target ? event.target.value : event
    const value = typeof raw === 'string' && field !== 'startedAt' ? raw.replace(/,/g, '') : raw
    setDraft((previous) => ({ ...previous, [field]: value }))
  }

  const checkOnBlur = (field) => () => {
    setErrors((previous) => ({ ...previous, [field]: firmFaults(draft)[field] ?? null }))
  }

  const save = (event) => {
    event.preventDefault()
    const faults = firmFaults(draft)
    setErrors(faults)
    if (Object.keys(faults).length > 0) {
      focusFirstInvalid(event.currentTarget)
      return
    }
    saveFirm({
      id: draft.id,
      firmName: draft.firmName.trim(),
      programName: draft.programName.trim(),
      startingBalance: Number(draft.startingBalance),
      profitTarget: Number(draft.profitTarget),
      maxDrawdown: Number(draft.maxDrawdown),
      drawdownType: draft.drawdownType,
      startedAt: draft.startedAt === '' ? null : draft.startedAt,
      dailyLossLimit: draft.dailyLossLimit === '' ? null : Number(draft.dailyLossLimit),
      consistencyCapPct: draft.consistencyCapPct === '' ? null : Number(draft.consistencyCapPct),
      minTradingDays: draft.minTradingDays === '' ? null : Number(draft.minTradingDays),
    })
    setDraft(emptyFirm())
    setErrors({})
  }

  const faultEntries = Object.entries(errors).filter(([, message]) => message)

  return (
    <Card
      title="Prop Firms"
      action={<span className="text-xs text-text-faint">Tracked on Insights</span>}
    >
      <div className="space-y-4">
        {settings.firms.length > 0 && (
          <ul className="space-y-2">
            {settings.firms.map((firm) => (
              <li
                key={firm.id}
                className="bg-surface-2/40 flex flex-wrap items-center justify-between gap-3 rounded-control border border-border px-3 py-2.5"
              >
                <div className="max-w-[72ch] leading-tight">
                  <p className="text-sm font-medium text-text">
                    {firm.firmName}
                    {firm.programName ? (
                      <span className="text-text-faint"> · {firm.programName}</span>
                    ) : null}
                  </p>
                  <p className="text-xs text-text-faint">
                    {formatCurrency(firm.startingBalance)} · {firm.drawdownType} drawdown{' '}
                    {formatCurrency(firm.maxDrawdown)} · target {formatCurrency(firm.profitTarget)}
                    {firm.startedAt ? ` · since ${formatDay(firm.startedAt)}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {settings.activeFirmId === firm.id ? (
                    <Badge variant="accent">Active</Badge>
                  ) : (
                    <button
                      type="button"
                      onClick={() => updateSettings({ activeFirmId: firm.id })}
                      className={SMALL_BUTTON}
                    >
                      Set Active
                    </button>
                  )}
                  {confirmingId === firm.id ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          removeFirm(firm.id)
                          setRemoved(firm)
                          setConfirmingId(null)
                        }}
                        className="press focus-ring border-danger/50 rounded-control border bg-[var(--ds-danger-soft)] px-2 py-1 text-xs font-medium text-danger transition-colors hover:border-danger"
                      >
                        Confirm Remove
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingId(null)}
                        className={SMALL_BUTTON}
                      >
                        Keep
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmingId(firm.id)}
                      aria-label={`Remove ${firm.firmName}`}
                      className="press focus-ring rounded-control border border-border bg-surface-2 p-1.5 text-text-muted transition-colors hover:text-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        {removed && (
          <div
            role="status"
            className="bg-surface-2/40 flex items-center justify-between gap-3 rounded-control border border-border px-3 py-2.5 text-sm"
          >
            <span className="text-text-muted">
              Removed {removed.firmName}
              {removed.programName ? ` · ${removed.programName}` : ''}.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  saveFirm(removed)
                  setRemoved(null)
                }}
                className={cn(SMALL_BUTTON, 'inline-flex items-center gap-1.5')}
              >
                <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                Undo
              </button>
              <button type="button" onClick={() => setRemoved(null)} className={SMALL_BUTTON}>
                Dismiss
              </button>
            </div>
          </div>
        )}

        <form onSubmit={save} noValidate className="space-y-3 border-t border-border pb-1 pt-4">
          <h3 className="text-[13px] font-semibold text-text">Add a Firm</h3>
          {faultEntries.length > 1 && (
            <div
              role="alert"
              className="border-danger/50 rounded-control border bg-[var(--ds-danger-soft)] px-3 py-2.5 text-sm text-danger"
            >
              <p className="font-medium">Fix these to add the firm:</p>
              <ul className="mt-1.5 space-y-1">
                {faultEntries.map(([field, message]) => (
                  <li key={field}>
                    <button
                      type="button"
                      onClick={(event) =>
                        event.currentTarget
                          .closest('form')
                          ?.querySelector(`[data-field="${field}"]`)
                          ?.focus()
                      }
                      className="press focus-ring rounded-control text-left text-xs underline underline-offset-2 transition-colors hover:text-text"
                    >
                      {FIRM_FIELD_LABELS[field] ?? field}: {message}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
            <AccountField label="Firm" required name="firmName" error={errors.firmName ?? null}>
              {(id, aria) => (
                <input
                  id={id}
                  {...aria}
                  value={draft.firmName}
                  onChange={update('firmName')}
                  onBlur={checkOnBlur('firmName')}
                  autoComplete="organization"
                  className={INPUT_CLASS}
                />
              )}
            </AccountField>
            <AccountField label="Program" name="programName">
              {(id, aria) => (
                <input
                  id={id}
                  {...aria}
                  value={draft.programName}
                  onChange={update('programName')}
                  className={INPUT_CLASS}
                />
              )}
            </AccountField>
            <AccountField
              label="Starting Balance ($)"
              required
              name="startingBalance"
              error={errors.startingBalance ?? null}
            >
              {(id, aria) => (
                <input
                  id={id}
                  {...aria}
                  {...NUMERIC}
                  value={draft.startingBalance}
                  onChange={update('startingBalance')}
                  onBlur={checkOnBlur('startingBalance')}
                  className={INPUT_CLASS}
                />
              )}
            </AccountField>
            <AccountField
              label="Profit Target ($)"
              required
              name="profitTarget"
              error={errors.profitTarget ?? null}
            >
              {(id, aria) => (
                <input
                  id={id}
                  {...aria}
                  {...NUMERIC}
                  value={draft.profitTarget}
                  onChange={update('profitTarget')}
                  onBlur={checkOnBlur('profitTarget')}
                  className={INPUT_CLASS}
                />
              )}
            </AccountField>
            <AccountField
              label="Max Drawdown ($)"
              required
              name="maxDrawdown"
              error={errors.maxDrawdown ?? null}
            >
              {(id, aria) => (
                <input
                  id={id}
                  {...aria}
                  {...NUMERIC}
                  value={draft.maxDrawdown}
                  onChange={update('maxDrawdown')}
                  onBlur={checkOnBlur('maxDrawdown')}
                  className={INPUT_CLASS}
                />
              )}
            </AccountField>
            <Select
              label="Drawdown Type"
              value={draft.drawdownType}
              onChange={update('drawdownType')}
              options={[
                { value: 'trailing', label: 'Trailing (follows high-water mark)' },
                { value: 'static', label: 'Static (from starting balance)' },
              ]}
            />
            <AccountField
              label="Evaluation Start (Optional)"
              name="startedAt"
              error={errors.startedAt ?? null}
              hint="Trades closed before this day do not count toward the firm."
            >
              {(id, aria) => (
                <input
                  id={id}
                  {...aria}
                  type="date"
                  value={draft.startedAt}
                  onChange={update('startedAt')}
                  onBlur={checkOnBlur('startedAt')}
                  className={INPUT_CLASS}
                />
              )}
            </AccountField>
            <AccountField
              label="Daily Loss Limit ($, Optional)"
              name="dailyLossLimit"
              error={errors.dailyLossLimit ?? null}
            >
              {(id, aria) => (
                <input
                  id={id}
                  {...aria}
                  {...NUMERIC}
                  value={draft.dailyLossLimit}
                  onChange={update('dailyLossLimit')}
                  onBlur={checkOnBlur('dailyLossLimit')}
                  className={INPUT_CLASS}
                />
              )}
            </AccountField>
            <AccountField
              label="Consistency Cap (%, Optional)"
              name="consistencyCapPct"
              error={errors.consistencyCapPct ?? null}
              hint="The most of total profit one day may hold."
            >
              {(id, aria) => (
                <input
                  id={id}
                  {...aria}
                  {...NUMERIC}
                  value={draft.consistencyCapPct}
                  onChange={update('consistencyCapPct')}
                  onBlur={checkOnBlur('consistencyCapPct')}
                  className={INPUT_CLASS}
                />
              )}
            </AccountField>
            <AccountField
              label="Min Trading Days (Optional)"
              name="minTradingDays"
              error={errors.minTradingDays ?? null}
            >
              {(id, aria) => (
                <input
                  id={id}
                  {...aria}
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={draft.minTradingDays}
                  onChange={update('minTradingDays')}
                  onBlur={checkOnBlur('minTradingDays')}
                  className={INPUT_CLASS}
                />
              )}
            </AccountField>
          </div>
          <button type="submit" className={SECONDARY_BUTTON}>
            <Save className="h-4 w-4" aria-hidden="true" />
            Add Firm
          </button>
        </form>
      </div>
    </Card>
  )
}
