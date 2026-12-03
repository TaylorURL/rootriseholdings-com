import { StaticRouter } from 'react-router-dom'
import { renderToPipeableStream } from 'react-dom/server'
import { Buffer } from 'node:buffer'
import { Writable } from 'node:stream'
import { AppRoutes } from './App.jsx'

/**
 * Must match the client's first render, which hydrates over it. Waits for `onAllReady`: routes
 * are code-split, so the shell alone is only the loading state.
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
