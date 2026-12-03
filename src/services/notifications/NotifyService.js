/**
 * Browser notifications for new calls: they reach the desktop and phone home screen with no
 * account. Permission is asked on a click, never on load, because a refused ask cannot be repeated.
 */

/** Where the tab is when a notification is worth sending at all. */
function canNotify() {
  return typeof window !== 'undefined' && 'Notification' in window
}

/** @returns {'granted'|'denied'|'default'|'unsupported'} */
export function notificationState() {
  if (!canNotify()) return 'unsupported'
  return Notification.permission
}

/**
 * Asks for permission, from a user gesture.
 *
 * @returns {Promise<'granted'|'denied'|'default'|'unsupported'>}
 */
export async function requestNotificationAccess() {
  if (!canNotify()) return 'unsupported'
  if (Notification.permission !== 'default') return Notification.permission
  try {
    return await Notification.requestPermission()
  } catch {
    return 'denied'
  }
}

/**
 * Sends one notification, if allowed. The tag is the signal's id, so a re-render or a second tab
 * cannot stack copies of the same call.
 *
 *
 * @param {object} args
 * @param {string} args.title
 * @param {string} args.body
 * @param {string} args.tag
 * @returns {boolean} whether it went out
 */
export function sendNotification({ title, body, tag }) {
  if (!canNotify() || Notification.permission !== 'granted') return false
  try {
    const notification = new Notification(title, { body, tag, icon: '/favicon.svg' })
    notification.onclick = () => {
      window.focus()
      notification.close()
    }
    return true
  } catch {
    return false
  }
}

/** The one-line summary a signal reads as on a lock screen. */
export function describeSignal(signal, displaySymbol, formatPrice) {
  const price = (value) => (formatPrice ? formatPrice(value) : String(value))
  return {
    title: `${signal.side} ${displaySymbol} · ${signal.grade} ${signal.setup}`,
    body: `Entry ${price(signal.entry)} · Stop ${price(signal.stop)} · Target ${price(signal.target)} · ${signal.rewardToRisk.toFixed(2)}:1`,
    tag: signal.id,
  }
}
