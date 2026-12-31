import fs from 'node:fs'
import path from 'node:path'

const INCLUDE = /^([ \t]*)<!-- include (\S+) -->\n/gm

/**
 * Puts the files index.html names in `<!-- include <path> -->` lines back in place, indented to
 * match the line, before anything else reads the page. A missing file fails the build.
 */
export function pageFragments() {
  return {
    name: 'page-fragments',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) =>
        html.replace(INCLUDE, (_line, indent, file) =>
          fs.readFileSync(path.resolve(file), 'utf8').replace(/^(?=.)/gm, indent)
        ),
    },
  }
}
