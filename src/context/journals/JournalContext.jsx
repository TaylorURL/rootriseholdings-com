import { createContext, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  loadJournal,
  saveJournal,
  backupJournalOnce,
  currentEquity,
} from '../../services/journals/JournalStoreService.js'
import { rebaseJournal, sameRecord } from '../../utils/journals/JournalMergeUtility.js'
import { markKept, markRemoved, replaceRecord } from '../../utils/journals/JournalRemovalUtility.js'
import { syncJournal } from '../../services/journals/JournalRemoteService.js'
import { loadSupabase } from '../../services/supabase/SupabaseService'
import { useAuth } from '../../hooks/auth/useAuth.js'
import {
  createTrade,
  closeTrade as closeTradeModel,
  validateTradeDraft,
  deriveTradeNumbers,
} from '../../utils/journals/TradeUtility.js'
import { computeDayState, evaluateTradeGate } from '../../utils/journals/JournalRuleUtility.js'
import { ctDateKey } from '../../utils/time/DeskTimeUtility.js'

/**
 * Changes are checked here so every page gets the same answer: a blocked trade cannot be saved,
 * and one that breaks a rule saves only after the break is acknowledged.
 */
export const JournalContext = createContext(null)

/** Re-derives "today" once a minute so day boundaries and session labels roll over. */
function useMinuteTick() {
  const [, setTick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setTick((value) => value + 1), 60000)
    return () => clearInterval(id)
  }, [])
}

/** How long a burst of edits settles for before the account is written to. */
const PUSH_DEBOUNCE_MS = 1500

export function JournalProvider({ children }) {
  const [journal, setJournal] = useState(loadJournal)
  const { user } = useAuth()
  const userId = user?.id ?? null
  useMinuteTick()

  // The account as last read or written, tagged with its user. Null until the first sync answers,
  // and nothing is written before then.
  const account = useRef(null)
  const signedInAs = useRef(userId)
  signedInAs.current = userId
  const saved = useRef(journal)
  const busy = useRef(false)
  const failedFor = useRef(null)
  const [turn, setTurn] = useState(0)
  const [sync, setSync] = useState({ state: 'idle', outcome: null, error: null })

  useEffect(() => {
    const held = saveJournal(journal, undefined, saved.current)
    // A refused write leaves storage, and so the base for the next merge, as it was.
    if (!held) return
    saved.current = held
    // Another tab's changes came back with the save.
    if (held !== journal) setJournal((current) => rebaseJournal(journal, current, held))
  }, [journal])

  /**
   * The first exchange after sign-in merges the account with this browser's copy; later ones save
   * edits once typing stops. One runs at a time, so a save always knows the version it replaces.
   */
  useEffect(() => {
    if (!userId) {
      account.current = null
      failedFor.current = null
      setSync({ state: 'idle', outcome: null, error: null })
      return
    }
    // The running exchange bumps `turn` when it ends, which brings this effect back.
    if (busy.current) return
    const known = account.current?.userId === userId ? account.current : null
    if (known && sameRecord(known.record, journal)) return
    // After a failure, wait for the next edit instead of retrying in a loop.
    if (failedFor.current?.userId === userId && failedFor.current.journal === journal) return

    if (!known) setSync({ state: 'syncing', outcome: null, error: null })
    const timer = setTimeout(
      async () => {
        busy.current = true
        const sent = journal
        let result
        try {
          result = await syncJournal(await loadSupabase(), userId, sent, known)
        } catch (cause) {
          result = { ok: false, outcome: null, error: String(cause?.message ?? cause), known }
        }
        busy.current = false
        setTurn((value) => value + 1)
        if (signedInAs.current !== userId) return

        failedFor.current = result.ok ? null : { userId, journal: sent }
        if (result.known) account.current = { ...result.known, userId }
        if (result.ok) {
          const held = result.known.record
          if (!sameRecord(held, sent)) {
            // Save the untouched local copy before anything replaces it.
            if (!known) backupJournalOnce(sent)
            // Edits made while the exchange ran are carried onto its result.
            setJournal((current) => rebaseJournal(sent, current, held))
          }
        }
        setSync((previous) => ({
          state: result.ok ? 'synced' : 'failed',
          outcome: result.outcome ?? previous.outcome,
          error: result.error,
        }))
      },
      known ? PUSH_DEBOUNCE_MS : 0
    )
    return () => clearTimeout(timer)
  }, [journal, userId, turn])

  const equity = currentEquity(journal)
  const dayState = useMemo(
    () => computeDayState({ trades: journal.trades, equity: equity ?? 0, now: new Date() }),
    [journal.trades, equity]
  )

  const addTrade = useCallback(
    (draft) => {
      const errors = validateTradeDraft(draft)
      if (Object.keys(errors).length > 0) return { ok: false, errors, blocks: [] }
      if (equity == null)
        return {
          ok: false,
          errors: {},
          blocks: ['Set the account equity under Account before logging trades.'],
        }
      const { plannedRR } = deriveTradeNumbers(draft, equity)
      const gate = evaluateTradeGate({
        draft,
        plannedRR,
        dayState: computeDayState({ trades: journal.trades, equity, now: new Date() }),
      })
      if (!gate.allowed) {
        const blocks = gate.blocks.length
          ? gate.blocks
          : gate.unacknowledged.map((departure) => `${departure.label}. ${departure.detail}`)
        return { ok: false, errors: {}, blocks }
      }
      const trade = createTrade(draft, { equity })
      setJournal((previous) => ({ ...previous, trades: [...previous.trades, trade] }))
      return { ok: true, trade, warnings: gate.warnings }
    },
    [journal.trades, equity]
  )

  const closeTrade = useCallback((tradeId, exitPrice) => {
    setJournal((previous) => ({
      ...previous,
      trades: previous.trades.map((trade) =>
        trade.id === tradeId && trade.status === 'open'
          ? closeTradeModel(trade, { exitPrice })
          : trade
      ),
    }))
  }, [])

  const deleteTrade = useCallback((tradeId) => {
    setJournal((previous) => ({
      ...markRemoved(previous, tradeId),
      trades: previous.trades.filter((trade) => trade.id !== tradeId),
    }))
  }, [])

  /**
   * Puts a deleted trade back in opening-time order. Restoring the same trade twice does nothing.
   */
  const restoreTrade = useCallback((trade) => {
    setJournal((previous) => {
      if (previous.trades.some((entry) => entry.id === trade.id)) return previous
      const trades = [...previous.trades, trade].sort(
        (a, b) => new Date(a.openedAt) - new Date(b.openedAt)
      )
      return { ...markKept(previous, trade.id), trades }
    })
  }, [])

  /** Replaces the whole record, which is what restoring a backup file is. */
  const replaceJournal = useCallback((record) => {
    setJournal((previous) => replaceRecord(previous, record))
  }, [])

  const updateSettings = useCallback((patch) => {
    setJournal((previous) => ({ ...previous, settings: { ...previous.settings, ...patch } }))
  }, [])

  const saveFirm = useCallback((firm) => {
    setJournal((previous) => {
      const firms = previous.settings.firms.some((entry) => entry.id === firm.id)
        ? previous.settings.firms.map((entry) => (entry.id === firm.id ? firm : entry))
        : [...previous.settings.firms, firm]
      return {
        ...markKept(previous, firm.id),
        settings: {
          ...previous.settings,
          firms,
          activeFirmId: previous.settings.activeFirmId ?? firm.id,
        },
      }
    })
  }, [])

  const removeFirm = useCallback((firmId) => {
    setJournal((previous) => {
      const firms = previous.settings.firms.filter((entry) => entry.id !== firmId)
      return {
        ...markRemoved(previous, firmId),
        settings: {
          ...previous.settings,
          firms,
          activeFirmId:
            previous.settings.activeFirmId === firmId
              ? (firms[0]?.id ?? null)
              : previous.settings.activeFirmId,
        },
      }
    })
  }, [])

  const savePlan = useCallback((plan) => {
    const dateKey = ctDateKey(new Date())
    setJournal((previous) => ({
      ...previous,
      plans: { ...previous.plans, [dateKey]: { ...plan, updatedAt: new Date().toISOString() } },
    }))
  }, [])

  const todayPlan = journal.plans[ctDateKey(new Date())] ?? null

  const value = useMemo(
    () => ({
      journal,
      trades: journal.trades,
      settings: journal.settings,
      equity,
      dayState,
      todayPlan,
      sync,
      addTrade,
      closeTrade,
      deleteTrade,
      restoreTrade,
      replaceJournal,
      updateSettings,
      saveFirm,
      removeFirm,
      savePlan,
    }),
    [
      journal,
      equity,
      dayState,
      todayPlan,
      sync,
      addTrade,
      closeTrade,
      deleteTrade,
      restoreTrade,
      replaceJournal,
      updateSettings,
      saveFirm,
      removeFirm,
      savePlan,
    ]
  )

  return <JournalContext.Provider value={value}>{children}</JournalContext.Provider>
}
