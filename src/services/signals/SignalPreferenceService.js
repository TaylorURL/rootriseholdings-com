// This browser's alert setting. The signal record lives on the server, so every device
// sees the same history; only the notification toggle belongs to the device.
const STORAGE_KEY = 'rr.signals.v1'
const VERSION = 2

function defaultPreferences() {
  return { notifications: false }
}

function defaultStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

/**
 * @param {Storage | null} [storage]
 * @returns {{notifications: boolean}}
 */
export function loadPreferences(storage = defaultStorage()) {
  if (!storage) return defaultPreferences()
  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (!raw) return defaultPreferences()
    const parsed = JSON.parse(raw)
    // Older saves also held signals here; only the preferences are kept.
    return { ...defaultPreferences(), ...(parsed?.preferences ?? {}) }
  } catch {
    return defaultPreferences()
  }
}

/**
 * @param {{notifications: boolean}} preferences
 * @param {Storage | null} [storage]
 */
export function savePreferences(preferences, storage = defaultStorage()) {
  if (!storage) return
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: VERSION, preferences }))
  } catch {
    // Storage full or private mode: the in-memory copy still drives the screen.
  }
}
