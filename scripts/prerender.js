import fs from 'node:fs'
import path from 'node:path'
import Beasties from 'beasties'
import {
  ORIGIN,
  DEFAULT_META,
  ROUTE_META,
  BREADCRUMB_TRAILS,
  BREADCRUMB_SCRIPT_ID,
  PRERENDERED_ROUTES,
} from '../src/constants/routes/RouteMetaConstants.js'
import { FAQ } from '../src/constants/marketing/FAQConstants.js'
import { render } from '../dist-ssr/EntryServer.js'

/**
 * Writes each public route as a finished HTML page with its own head and content, so the
 * page shows before the scripts run and crawlers that don't run scripts see real content
 * and the right title.
 */
const OUT = path.resolve('dist')

function escapeAttribute(value) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
}

// Replaces the content of a head tag matched by attribute, e.g. property="og:title". The
// formatter can split a long meta tag across lines, so the match allows that.
function setContent(html, attribute, value) {
  const pattern = new RegExp(`(<meta[^>]*?${attribute}[^>]*?content=")[^"]*(")`, 's')
  // Checked apart from whether the value changed, because on the home route every value
  // already matches the template.
  if (!pattern.test(html)) throw new Error(`prerender: no head tag matched ${attribute}`)
  return html.replace(pattern, `$1${escapeAttribute(value)}$2`)
}

function head(html, route) {
  const meta = ROUTE_META[route] ?? DEFAULT_META
  const description = meta.description ?? DEFAULT_META.description
  const url = `${ORIGIN}${route}`
  let next = html.replace(/<title>[^<]*<\/title>/, `<title>${escapeAttribute(meta.title)}</title>`)
  next = next.replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${escapeAttribute(url)}$2`)
  next = setContent(next, 'name="description"', description)
  next = setContent(next, 'property="og:title"', meta.title)
  next = setContent(next, 'property="og:description"', description)
  next = setContent(next, 'property="og:url"', url)
  next = setContent(next, 'name="twitter:title"', meta.title)
  next = setContent(next, 'name="twitter:description"', description)
  return next
}

// Puts the stylesheet before the scripts in the head. Nothing paints until the small
// stylesheet arrives, so it shouldn't queue behind scripts many times its size.
function stylesheetFirst(html) {
  const sheets = html.match(/^[ \t]*<link rel="stylesheet"[^>]*>\n/gm)
  if (!sheets) throw new Error('prerender: the shell head carries no stylesheet')
  let next = html
  for (const sheet of sheets) next = next.replace(sheet, '')
  const anchor = next.match(/^[ \t]*<(?:script type="module"|link rel="modulepreload")[^>]*>/m)
  if (!anchor) throw new Error('prerender: the shell head carries no module script')
  return next.replace(anchor[0], `${sheets.join('')}${anchor[0]}`)
}

/**
 * Starts the scripts one frame after the first paint. Each page is already complete HTML,
 * but on a slow phone a module script can run before anything paints, leaving the page
 * blank while it loads. The entry's script tag is replaced by an inline module that loads it
 * after the first frame, and the chunk preloads move with it so they don't compete with the
 * page for bandwidth.
 */
function paintFirst(html, extra = []) {
  const entry = html.match(/^[ \t]*<script type="module" crossorigin src="([^"]+)"><\/script>\n/m)
  if (!entry) throw new Error('prerender: the shell head carries no module entry')
  const [tag, src] = entry
  let next = html
  const graph = []
  for (const link of html.match(/^[ \t]*<link rel="modulepreload"[^>]*>\n/gm) ?? []) {
    graph.push(link.match(/href="([^"]+)"/)[1])
    next = next.replace(link, '')
  }
  const chunks = [src, ...graph, ...extra.map((file) => `/${file}`)].filter(
    (href, index, all) => all.indexOf(href) === index
  )
  const boot = `    <script type="module">
      const chunks = ${JSON.stringify(chunks)}
      const start = () => {
        for (const href of chunks) {
          const link = document.createElement('link')
          link.rel = 'modulepreload'
          link.crossOrigin = 'anonymous'
          link.href = href
          document.head.appendChild(link)
        }
        import(${JSON.stringify(src)})
      }
      requestAnimationFrame(() => requestAnimationFrame(start))
    </script>\n`
  return next.replace(tag, boot)
}

// The chunks the home page's content needs that the entry doesn't import, so they would
// otherwise only be found once the entry has run.
function homeChunks() {
  const chunks = JSON.parse(fs.readFileSync(path.join(OUT, '.home-chunks.json'), 'utf8'))
  // A preload pointing at a missing file wastes a request and logs an error nobody sees until
  // they open the console, so the build fails instead.
  for (const file of chunks) {
    if (!fs.existsSync(path.join(OUT, file))) {
      throw new Error(
        `prerender: the home document would preload ${file}, which the build did not emit`
      )
    }
  }
  return chunks
}

/**
 * Writes the route's breadcrumb data into its HTML, so crawlers see it without running
 * scripts. It uses the id the head hook looks for, so hydration reuses this node instead of
 * adding a second one.
 */
function breadcrumb(html, route) {
  const trail = BREADCRUMB_TRAILS[route]
  if (!trail) return html
  const list = JSON.stringify(
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: trail.map((crumb, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: crumb.name,
        item: `${ORIGIN}${crumb.path}`,
      })),
    },
    null,
    2
  )
  return html.replace(
    '</head>',
    `    <script type="application/ld+json" id="${BREADCRUMB_SCRIPT_ID}">\n${list}\n    </script>\n  </head>`
  )
}

/** The home document alone carries the questions. */
function homeExtras(html) {
  const faq = JSON.stringify(
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: FAQ.map((entry) => ({
        '@type': 'Question',
        name: entry.question,
        acceptedAnswer: { '@type': 'Answer', text: entry.answer },
      })),
    },
    null,
    2
  )
  return html.replace(
    '</head>',
    `    <script type="application/ld+json">\n${faq}\n    </script>\n  </head>`
  )
}

/**
 * Inlines the CSS each page's first screen needs, and loads the full stylesheet without
 * blocking paint (on a media query that matches nothing, switched on when it loads).
 * Rules keyed on data- or aria- attributes are always kept, because those states (theme,
 * scrolled bar, open menu) are set after the page loads. Font faces are kept too, since the
 * head preloads the font files.
 */
function inliner() {
  return new Beasties({
    path: OUT,
    publicPath: '/',
    preload: 'media',
    pruneSource: false,
    inlineFonts: true,
    preloadFonts: false,
    allowRules: [/\[(data|aria)-/],
    reduceInlineStyles: false,
    mergeStylesheets: false,
    logLevel: 'silent',
  })
}

// Beasties marks the element it processed; the page doesn't need that attribute.
const CONTAINER_STAMP = ' data-beasties-container'

const ENTITIES = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#x27;': "'",
}

/*
 * Text inside a style tag is never decoded, so an apostrophe escaped as `&#x27;` would stay
 * six characters long. Hydration would then see a different stylesheet and redraw the whole
 * page. React escapes it anyway, so it is put back here when writing the file.
 */
const rawText = (markup) =>
  markup.replace(
    /(<style\b[^>]*>)([\s\S]*?)(<\/style>)/g,
    (whole, open, body, close) =>
      open + body.replace(/&(?:amp|lt|gt|quot|#x27);/g, (e) => ENTITIES[e]) + close
  )

const shell = stylesheetFirst(fs.readFileSync(path.join(OUT, 'index.html'), 'utf8'))
if (!shell.includes('<div id="root"></div>')) {
  throw new Error('prerender: the shell no longer has an empty #root to render into')
}

/**
 * The template as served for every signed-in route. Its canonical link would point at the
 * home page from all of them, so it is removed and the page is marked noindex.
 */
function gated(html) {
  const canonical = /^[ \t]*<link rel="canonical"[^>]*>\n/m
  if (!canonical.test(html)) throw new Error('prerender: the shell head carries no canonical link')
  return html.replace(canonical, '    <meta name="robots" content="noindex" />\n')
}

// Signed-in routes aren't prerendered; they get the empty template. Giving them another
// route's HTML would make the app hydrate the wrong page and then rebuild it.
fs.writeFileSync(path.join(OUT, 'shell.html'), gated(shell))
console.log('wrote     shell.html for the routes that mount rather than hydrate')

const inline = inliner()
const home = homeChunks()

for (const route of PRERENDERED_ROUTES) {
  const markup = await render(route)
  let html = paintFirst(head(shell, route), route === '/' ? home : []).replace(
    '<div id="root"></div>',
    `<div id="root">${rawText(markup)}</div>`
  )
  html = breadcrumb(html, route)
  if (route === '/') html = homeExtras(html)
  html = (await inline.process(html)).replace(CONTAINER_STAMP, '')

  const dir = route === '/' ? OUT : path.join(OUT, route.replace(/^\//, ''))
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'index.html'), html)
  const words = markup
    .replace(/<[^>]*>/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length
  console.log(`prerendered ${route.padEnd(9)} ${words} words`)
}

fs.rmSync(path.join(OUT, '.home-chunks.json'), { force: true })
