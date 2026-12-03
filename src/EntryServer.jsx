import { StaticRouter } from 'react-router-dom'
import { renderToPipeableStream } from 'react-dom/server'
import { Buffer } from 'node:buffer'
import { Writable } from 'node:stream'
import { AppRoutes } from './App.jsx'

/**
 * Renders a route to HTML at build time. The client hydrates over it, so this must match the
 * client's first render. Waits for `onAllReady`, not `onShellReady`, because routes are
 * code-split and the shell alone is only the loading state.
 */
export function render(path) {
  return new Promise((resolve, reject) => {
    const chunks = []
    const sink = new Writable({
      write(chunk, encoding, done) {
        chunks.push(Buffer.from(chunk))
        done()
      },
    })
    sink.on('finish', () => resolve(Buffer.concat(chunks).toString('utf8')))

    const stream = renderToPipeableStream(
      <StaticRouter location={path}>
        <AppRoutes />
      </StaticRouter>,
      {
        onAllReady() {
          stream.pipe(sink)
        },
        onError: reject,
      }
    )
  })
}
