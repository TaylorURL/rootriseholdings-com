import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  loadJournal,
  saveJournal,
  backupJournalOnce,
  currentEquity,
} from '../../services/journals/JournalStoreService.js'
import { reconcile, sameRecord } from '../../utils/journals/JournalMergeUtility.js'
import { fetchJournal, pushJournal } from '../../services/journals/JournalRemoteService.js'
import { loadSupabase } from '../../services/supabase/SupabaseService'
import { useAuth } from '../auth/AuthContext.jsx'
import {
  createTrade,
  closeTrade as closeTradeModel,
  validateTradeDraft,
  deriveTradeNumbers,
} from '../../models/journals/Trade.js'
import { computeDayState, evaluateTradeGate } from '../../utils/journals/JournalRuleUtility.js'
import { ctDateKey } from '../../utils/time/DeskTimeUtility.js'

/**
 * Journal state for the whole app: trades, settings, day plans, and today's rule state.
 * Changes are checked here, so every page gets the same answer: a blocked trade cannot be
 * saved, and one that breaks a rule saves only after the break is acknowledged.
 */
const JournalContext = createContext(null)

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

  // Null until the first sync answers. Nothing is pushed before then, or a new device would
  // overwrite an account it never read.
  const syncedFor = useRef(null)
  /** The record the account is known to be holding, so an unchanged one is not resent. */
  const lastPushed = useRef(null)
  const [sync, setSync] = useState({ state: 'idle', outcome: null, error: null })

  useEffect(() => {
    saveJournal(journal)
  }, [journal])

  /**
   * Merges the account's journal with this browser's, once per sign-in. Signed out, only local
   * storage is used. Signed in, the account is the record and local storage is its cache.
   */
  useEffect(() => {
    if (!userId) {
      syncedFor.current = null
      lastPushed.current = null
      setSync({ state: 'idle', outcome: null, error: null })
      return
    }
    if (syncedFor.current === userId) return

    let active = true
    setSync({ state: 'syncing', outcome: null, error: null })

    const run = async () => {
      const supabase = await loadSupabase()
      const remote = await fetchJournal(supabase, userId)
      if (!active) return

      // Merge the current record, not the one captured when the fetch started, so edits made
      // during the fetch are kept.
      let decision = null
      setJournal((current) => {
        decision = reconcile(current, remote)
        if (!decision.adopt) return current
        // Save the untouched local copy before anything replaces it.
        backupJournalOnce(current)
        return decision.adopt
      })

      if (!active || !decision) return

      if (decision.push) {
        const written = await pushJournal(supabase, userId, decision.push, {
          migrated: decision.migrated,
        })
        if (!active) return
        if (!written.ok) {
          setSync({ state: 'failed', outcome: decision.outcome, error: written.error })
          return
        }
      }

      lastPushed.current = decision.push ?? decision.adopt ?? remote.record
      syncedFor.current = userId
      setSync({
        state: remote.state === 'unavailable' || remote.state === 'error' ? 'failed' : 'synced',
        outcome: decision.outcome,
        error: remote.error,
      })
    }

    run()
    return () => {
      active = false
    }
  }, [userId])

  /**
   * Pushes later changes once typing stops (a form writes on every keystroke). Waits for the
   * first sync, so an edit never reaches the account before the merge.
   */
  useEffect(() => {
    if (!userId || syncedFor.current !== userId) return
    // Skip an unchanged record, or the first render after sign-in would push it straight back.
    if (lastPushed.current !== null && sameRecord(lastPushed.current, journal)) return

    let active = true
    const timer = setTimeout(async () => {
      const supabase = await loadSupabase()
      if (!active) return
      const written = await pushJournal(supabase, userId, journal)
      if (!active) return
      if (written.ok) lastPushed.current = journal
      setSync((previous) =>
        written.ok
          ? { state: 'synced', outcome: previous.outcome, error: null }
          : { state: 'failed', outcome: previous.outcome, error: written.error }
      )
    }, PUSH_DEBOUNCE_MS)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [journal, userId, sync.state])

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
      ...previous,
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
      return { ...previous, trades }
    })
  }, [])

  /** Replaces the whole record, which is what restoring a backup file is. */
  const replaceJournal = useCallback((record) => {
    setJournal(record)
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
        ...previous,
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
        ...previous,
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

export function useJournal() {
  const context = useContext(JournalContext)
  if (!context) throw new Error('useJournal must be used within a JournalProvider')
  return context
}
