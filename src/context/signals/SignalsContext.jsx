import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { PUBLISHED_INSTRUMENTS, readInstrument } from '../../utils/signals/SignalEngineUtility.js'
import { SETTLED, signalStats } from '../../models/signals/Signal.js'
import { fetchLastSweep, fetchSignals } from '../../services/signals/SignalRemoteService.js'
import { describeFeedFailure } from '../../services/markets/ChartFeedService.js'
import { loadPreferences, savePreferences } from '../../services/signals/SignalPreferenceService.js'
import {
  describeSignal,
  notificationState,
  sendNotification,
} from '../../services/notifications/NotifyService.js'
import {
  INSTRUMENT_META,
  decimalsForInstrument,
} from '../../constants/instruments/InstrumentConstants.js'
import { formatInstrumentPrice } from '../../utils/formatting/FormatUtility.js'

/**
 * The signal record and the live structure read. The record comes from the server's sweep and
 * is only read here, so every device shows the same history. The structure read is recomputed
 * in the tab. Browser notifications here are the backup channel: they cover calls the server
 * has not delivered, for readers who turned them on in this browser.
 */
const SignalsContext = createContext(null)

// The shortest timeframe is 15 minutes, so a 2-minute read sees every bar close.
const READ_MS = 120_000

// The server sweeps on its own clock; this only sets how fast a new call shows up here.
const RECORD_MS = 60_000

export function SignalsProvider({ children }) {
  const [signals, setSignals] = useState([])
  const [recordError, setRecordError] = useState(null)
  const [reads, setReads] = useState({})
  const [unread, setUnread] = useState({})
  const [sweeping, setSweeping] = useState(true)
  const [lastSweep, setLastSweep] = useState(null)
  const [deskSweep, setDeskSweep] = useState(null)
  const [preferences, setPreferences] = useState(loadPreferences)
  const [permission, setPermission] = useState(notificationState)
  const announced = useRef(new Set())
  const seededAnnouncements = useRef(false)
  // A ref, because the interval is set up once and would otherwise read a stale preference.
  const wantsNotifications = useRef(preferences.notifications)

  useEffect(() => {
    wantsNotifications.current = preferences.notifications
    savePreferences(preferences)
  }, [preferences])

  const readRecord = useCallback(async (abort) => {
    // The heartbeat explains an empty record, so both are read together.
    const [{ signals: record, error }, run] = await Promise.all([
      fetchSignals({ signal: abort }),
      fetchLastSweep({ signal: abort }),
    ])
    if (abort?.aborted) return
    setRecordError(error)
    setDeskSweep(run)
    setSignals(record)

    // Do not announce the record as it stood on the first read, or opening the tab would
    // notify every call made while away. A failed read does not count as the first read.
    if (!seededAnnouncements.current) {
      if (error) return
      for (const entry of record) announced.current.add(entry.id)
      seededAnnouncements.current = true
      return
    }

    for (const entry of record) {
      if (announced.current.has(entry.id)) continue
      announced.current.add(entry.id)
      // The switch controls delivery, not just the permission prompt.
      if (!wantsNotifications.current) continue
      // A call that is already settled is history and does not notify.
      if (SETTLED.has(entry.status)) continue
      // Skip calls the server already delivered; this channel only covers what it could not.
      if (entry.notifiedAt) continue
      const meta = INSTRUMENT_META[entry.symbol]
      sendNotification(
        describeSignal(entry, meta?.displaySymbol ?? entry.symbol, (value) =>
          formatInstrumentPrice(value, entry.symbol, decimalsForInstrument(entry.symbol))
        )
      )
    }
  }, [])

  const readStructure = useCallback(async (abort) => {
    setSweeping(true)
    try {
      const results = await Promise.all(
        PUBLISHED_INSTRUMENTS.map((meta) =>
          readInstrument(meta, abort).catch(() => ({ ok: false, symbol: meta.symbol }))
        )
      )
      if (abort?.aborted) return
      const next = {}
      const missed = {}
      for (const result of results) {
        if (result?.ok) next[result.symbol] = result
        else if (result?.symbol) missed[result.symbol] = describeFeedFailure(result)
      }
      setReads(next)
      setUnread(missed)
      setLastSweep(Date.now())
    } finally {
      if (!abort?.aborted) setSweeping(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    readRecord(controller.signal)
    const timer = setInterval(() => readRecord(controller.signal), RECORD_MS)
    return () => {
      controller.abort()
      clearInterval(timer)
    }
  }, [readRecord])

  useEffect(() => {
    const controller = new AbortController()
    readStructure(controller.signal)
    const timer = setInterval(() => readStructure(controller.signal), READ_MS)
    return () => {
      controller.abort()
      clearInterval(timer)
    }
  }, [readStructure])

  const setNotifications = useCallback((enabled, state) => {
    setPermission(state ?? notificationState())
    setPreferences((previous) => ({ ...previous, notifications: enabled }))
  }, [])

  const refresh = useCallback(() => {
    readRecord()
    readStructure()
  }, [readRecord, readStructure])

  const stats = useMemo(() => signalStats(signals), [signals])

  const value = useMemo(
    () => ({
      signals,
      recordError,
      deskSweep,
      preferences,
      permission,
      reads,
      unread,
      stats,
      sweeping,
      lastSweep,
      refresh,
      setNotifications,
    }),
    [
      signals,
      recordError,
      deskSweep,
      preferences,
      permission,
      reads,
      unread,
      stats,
      sweeping,
      lastSweep,
      refresh,
      setNotifications,
    ]
  )

  return <SignalsContext.Provider value={value}>{children}</SignalsContext.Provider>
}

export function useSignals() {
  const context = useContext(SignalsContext)
  if (!context) throw new Error('useSignals must be used within a SignalsProvider')
  return context
}
