import fs from 'node:fs'
import path from 'node:path'
// Records which chunks the home page preloads (only known while the bundle is written) for
// the prerender step, and makes preview serve each path the way the host does.
/** The route whose chunk the home document preloads. */
const HOME_MODULE = 'views/marketing/HomeView'

export function routeDocuments() {
  let homeChunks = []
  let isServerBuild = false
  return {
    name: 'route-documents',
    configResolved(config) {
      // The server build has its own chunk names, which the browser can't load, so only
      // the client build writes the manifest.
      isServerBuild = Boolean(config.build?.ssr)
    },
    generateBundle(options, bundle) {
      if (isServerBuild) return
      // The home page is the landing route, so its chunk is fetched alongside the entry
      // instead of after it, without adding it to every other route's entry.
      const seen = new Set()
      const collect = (fileName) => {
        if (!fileName || seen.has(fileName)) return
        seen.add(fileName)
        for (const dependency of bundle[fileName]?.imports ?? []) collect(dependency)
      }
      for (const [fileName, chunk] of Object.entries(bundle)) {
        if (chunk.type === 'chunk' && chunk.facadeModuleId?.includes(HOME_MODULE)) {
          collect(fileName)
        }
      }
      const entry = Object.values(bundle).find((c) => c.type === 'chunk' && c.isEntry)
      for (const fileName of entry?.imports ?? []) seen.delete(fileName)
      seen.delete(entry?.fileName)
      homeChunks = [...seen]
    },
    /**
     * Makes preview serve each path the way the host does: a prerendered page gets its own
     * HTML and signed-in routes get the empty template. Otherwise preview serves the home
     * page's HTML for every path and hides hydration bugs.
     */
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url || '/').split('?')[0]
        const outDir = path.resolve('dist')
        if (url.startsWith('/app')) {
          req.url = '/shell.html'
          return next()
        }
        const candidate = path.join(outDir, url, 'index.html')
        if (url !== '/' && fs.existsSync(candidate)) {
          req.url = `${url.replace(/\/$/, '')}/index.html`
        }
        next()
      })
    },

    closeBundle() {
      if (isServerBuild) return
      // Rollup runs this hook after a failed build too, when the output folder may not exist.
      // Without this check, the write error would hide the real build error.
      if (!fs.existsSync(path.resolve('dist'))) return
      fs.writeFileSync(
        path.join(path.resolve('dist'), '.home-chunks.json'),
        JSON.stringify(homeChunks, null, 2)
      )
    },
  }
}
