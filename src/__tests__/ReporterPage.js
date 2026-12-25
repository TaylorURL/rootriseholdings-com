import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const PAGE = readFileSync(path.join(ROOT, 'index.html'), 'utf8')

const inline = [...PAGE.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1])
export const reporter = inline.find((source) => source.includes('/report'))

// Runs the reporter alone and returns what it posted and held. There is no `Worker` here, so
// reports go through `sendBeacon`, which a test can read.
export function collector(scriptTags) {
  const posted = []
  const listeners = {}
  // The stylesheet retry is spread over seconds, so the test drives the clock by hand.
  const pending = []
  const sheets = []
  const reloads = []
  // Each retry is its own image, not a change to the element on the page.
  const probes = []
  const clock = { now: 0 }
  const sandbox = {
    JSON,
    URL,
    Error,
    Promise,
    Date,
    location: {
      href: 'https://www.rootriseholdings.com/app',
      search: '',
      origin: 'https://www.rootriseholdings.com',
      hostname: 'www.rootriseholdings.com',
    },
    navigator: {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) Safari/604.1',
      sendBeacon(endpoint, body) {
        posted.push(JSON.parse(body))
        return true
      },
    },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    sessionStorage: { getItem: () => null, setItem() {} },
    addEventListener(type, handler) {
      ;(listeners[type] = listeners[type] || []).push(handler)
    },
    document: {
      addEventListener() {},
      head: {
        appendChild(node) {
          sheets.push(node)
        },
      },
      createElement: (tagName) => {
        const attributes = {}
        return {
          tagName: String(tagName).toUpperCase(),
          getAttribute: (name) => (name in attributes ? attributes[name] : null),
          setAttribute(name, value) {
            attributes[name] = String(value)
          },
        }
      },
      // The scripts the page loads from other sites, which the reporter checks.
      getElementsByTagName: () => scriptTags || [],
    },
    console: { error() {}, warn() {}, trace() {}, assert() {}, log() {} },
    setTimeout(run, after) {
      pending.push({ run, due: clock.now + (Number(after) || 0) })
      return pending.length
    },
    clearTimeout(handle) {
      if (pending[handle - 1]) pending[handle - 1].run = null
    },
  }
  sandbox.Image = function Image() {
    const probe = { src: '', onload: null, onerror: null }
    probes.push(probe)
    return probe
  }
  sandbox.location.reload = () => reloads.push(true)
  sandbox.window = sandbox
  sandbox.self = sandbox
  const context = vm.createContext(sandbox)
  new vm.Script(reporter, { filename: 'https://www.rootriseholdings.com/app' }).runInContext(
    context
  )
  return {
    posted,
    /** Sends the page's own `error` listener an event, the only real way to test it. */
    throws(event) {
      for (const handler of listeners.error || []) handler({ preventDefault() {}, ...event })
    },
    /**
     * The same for rejections, where an extension's messaging failure lands, often with no
     * filename or stack.
     */
    rejects(reason) {
      for (const handler of listeners.unhandledrejection || [])
        handler({ preventDefault() {}, reason })
    },
    held() {
      return sandbox.window.__reporter.replay()
    },
    /** Moves the clock on and runs whatever the page had waiting by then. */
    tick(ms) {
      clock.now += Number(ms) || 0
      for (const task of pending.slice()) {
        if (task.run && task.due <= clock.now) {
          const run = task.run
          task.run = null
          run()
        }
      }
    },
    /** Every link the page appended to the head, in the order it asked. */
    sheets: () => sheets,
    reloads: () => reloads.length,
    /** Every try the asking has made, in the order it made them. */
    asked: () => probes.map((probe) => probe.src),
    /** What the try numbered `n` was asked for, one-based. */
    ask: (n) => (probes[n - 1] ? probes[n - 1].src : null),
    /** That try coming back refused. */
    refuse(n) {
      const probe = probes[n - 1]
      if (!probe) throw new Error(`the asking never made a try numbered ${n}`)
      if (probe.onerror) probe.onerror()
    },
    /** That try coming back with the picture on it. */
    deliver(n) {
      const probe = probes[n - 1]
      if (!probe) throw new Error(`the asking never made a try numbered ${n}`)
      if (probe.onload) probe.onload()
    },
  }
}

/** The page as it is served: its own bundle, and the tracker with the attribute. */
export const PAGE_SCRIPTS = [
  {
    src: 'https://www.rootriseholdings.com/assets/index-abcd1234.js',
    crossOrigin: 'anonymous',
  },
  {
    src: 'https://gujgtjqqurildqurpffh.supabase.co/functions/v1/analytics-tracker',
    crossOrigin: 'anonymous',
  },
]
