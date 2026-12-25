import { useId, useState } from 'react'
import { Download, OctagonAlert, Upload } from 'lucide-react'
import Card from '../../../components/ui/Card'
import { useJournal } from '../../../hooks/journals/useJournal'
import { closedTrades } from '../../../utils/journals/JournalStatsUtility.js'
import { parseJournal, serializeJournal } from '../../../services/journals/JournalStoreService.js'
import { ctDateKey } from '../../../utils/time/DeskTimeUtility.js'
import { cn } from '../../../utils/styles/ClassNameUtility'
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../../constants/ui/FormStyleConstants'

// Download the journal as a file, or restore one. A restore asks first, since it cannot be undone.
export default function BackupCard() {
  const { journal, trades, replaceJournal } = useJournal()
  const [pending, setPending] = useState(null)
  const [message, setMessage] = useState(null)
  const [fault, setFault] = useState(null)
  const fileId = useId()
  const closed = closedTrades(trades).length

  const download = () => {
    const blob = new Blob([serializeJournal(journal)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `root-and-rise-journal-${ctDateKey(new Date())}.json`
    anchor.click()
    URL.revokeObjectURL(url)
    setFault(null)
    setMessage(`Downloaded a copy with ${trades.length} trades.`)
  }

  const onFile = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setMessage(null)
    const record = parseJournal(await file.text())
    if (!record) {
      setFault('That file is not a journal this desk can read.')
      return
    }
    setFault(null)
    setPending({ record, name: file.name })
  }

  const restore = () => {
    replaceJournal(pending.record)
    setMessage(`Restored ${pending.name}.`)
    setPending(null)
  }

  const pendingClosed = pending
    ? pending.record.trades.filter((t) => t.status === 'closed').length
    : 0

  return (
    <Card title="Backup">
      <div className="space-y-4">
        <p className="max-w-[72ch] text-sm leading-relaxed text-text-muted">
          The journal is saved to your account, so it follows you to any browser you sign in on. A
          downloaded copy does not depend on the account, so it is still worth taking after a
          session.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={download} className={PRIMARY_BUTTON}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Download Journal
          </button>
          <label htmlFor={fileId} className={cn(SECONDARY_BUTTON, 'cursor-pointer')}>
            <Upload className="h-4 w-4" aria-hidden="true" />
            Restore from File
          </label>
          <input
            id={fileId}
            type="file"
            accept="application/json,.json"
            onChange={onFile}
            className="sr-only"
          />
          <span className="text-xs text-text-faint">
            {trades.length} trades on file, {closed} closed.
          </span>
        </div>
        {message ? (
          <p role="status" className="text-sm text-text-muted">
            {message}
          </p>
        ) : null}
        {fault ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-control bg-[var(--ds-danger-soft)] px-3 py-2.5 text-sm text-danger"
          >
            <OctagonAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {fault}
          </p>
        ) : null}
        {pending ? (
          <div
            role="alertdialog"
            aria-label="Replace the journal"
            className="border-warning/40 bg-[var(--ds-warning-soft)]/40 space-y-3 rounded-control border p-3"
          >
            <p className="text-sm text-text">
              <span className="font-medium">{pending.name}</span> holds{' '}
              {pending.record.trades.length} trades, {pendingClosed} closed, and{' '}
              {pending.record.settings.firms.length}{' '}
              {pending.record.settings.firms.length === 1 ? 'firm' : 'firms'}. Restoring it replaces
              the whole journal on this account, and that cannot be undone.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={restore}
                className="press focus-ring border-danger/50 rounded-control border bg-[var(--ds-danger-soft)] px-3 py-2 text-sm font-medium text-danger transition-colors hover:border-danger"
              >
                Replace Journal
              </button>
              <button type="button" onClick={() => setPending(null)} className={SECONDARY_BUTTON}>
                Cancel
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </Card>
  )
}
