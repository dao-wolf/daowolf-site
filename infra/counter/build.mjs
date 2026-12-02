// Builds what the counter's AWS pieces run, into infra/counter/build/ (not committed):
//
//   node infra/counter/build.mjs [folder]   writes edge.js, the CloudFront Function's code, and lambda/, the
//                                           folder the template's Lambdas are zipped from, into the folder
//                                           (default infra/counter/build). It needs the built site (pnpm build)
//                                           for the list of pages, lambda/pages.json.
//
// A CloudFront Function is one script with no imports, so the shared message definition (src/lib/counterMessage.mjs)
// goes in front of the handler with its `export` keywords taken off.

import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { basename, dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { isPagePath } from "../../src/lib/counterMessage.mjs"

const here = dirname(fileURLToPath(import.meta.url))
// Stryker disable StringLiteral: a wrong path throws when the script loads, before any test runs
const SHARED = join(here, "../../src/lib/counterMessage.mjs")
const EDGE_HANDLER = join(here, "edge/handler.js")
const LAMBDAS = join(here, "lambda")
const DIST = join(here, "../../dist")
// How the Lambdas' files import the shared definition from the repo, and from the folder they are zipped in.
const SHARED_IMPORT = "../../../src/lib/counterMessage.mjs"
// Stryker restore StringLiteral

/** The CloudFront Function's code: the shared definition, then the handler. The arguments are for the tests. */
export function edgeSource(
  shared = readFileSync(SHARED, "utf8"),
  handler = readFileSync(EDGE_HANDLER, "utf8")
) {
  return `${shared.replace(/^export /gm, "").trim()}\n\n${handler.trim()}\n`
}

/**
 * The Lambdas' files by name: each .mjs file with its import of the shared definition pointed at the copy beside it,
 * and that copy. Nothing else in the folder (an editor's leftovers, say) is zipped. The arguments are for the tests.
 */
export function lambdaFiles(
  names = readdirSync(LAMBDAS),
  shared = readFileSync(SHARED, "utf8")
) {
  const files = { "counterMessage.mjs": shared }
  for (const name of names.filter(file => file.endsWith(".mjs")))
    files[name] = readFileSync(join(LAMBDAS, name), "utf8").replaceAll(
      SHARED_IMPORT,
      "./counterMessage.mjs"
    )
  return files
}

/** True when two paths are the same folder on disk, however they are spelled (case, links): same device and number. */
function sameFolder(a, b) {
  const first = statSync(a)
  const second = statSync(b)
  // Stryker disable next-line all: a folder on another device that has the same number cannot be made in a test
  return first.dev === second.dev && first.ino === second.ino
}

const LOC = /<loc>([^<]+)<\/loc>/g

/**
 * The paths of the built site's pages, from its sitemap files in `dist`, sorted and without repeats. A sitemap index
 * that names a file this does not read is an error, not a quiet gap in the list.
 */
export function sitemapPaths(dist = DIST) {
  const files = existsSync(dist)
    ? readdirSync(dist).filter(name => /^sitemap-\d+\.xml$/.test(name))
    : []
  const index = join(dist, "sitemap-index.xml")
  if (existsSync(index))
    for (const found of readFileSync(index, "utf8").matchAll(LOC)) {
      const name = basename(new URL(found[1]).pathname)
      if (!files.includes(name))
        throw new Error(`sitemap-index.xml names ${name}, which is not read`)
    }
  const paths = new Set()
  for (const file of files)
    for (const found of readFileSync(join(dist, file), "utf8").matchAll(LOC))
      paths.add(new URL(found[1]).pathname)
  if (paths.size === 0)
    throw new Error(`No pages found in ${dist}: build the site first`)
  return [...paths].sort()
}

/**
 * Writes the build into `out`: edge.js, and lambda/ with the Lambdas' files and the list of pages. It clears lambda/
 * first, so a file left from an older build is never zipped. It refuses a page the validator would turn away, which
 * would never be counted, and a folder whose lambda/ is the Lambdas' own source folder, which it would clear. It
 * returns the list of pages. The arguments are for the tests.
 */
// Stryker disable next-line StringLiteral: only the script's own run uses the default (tested by running it)
export function build(out = join(here, "build"), pages = sitemapPaths()) {
  const unusable = pages.filter(path => !isPagePath(path))
  if (unusable.length > 0)
    throw new Error(`The counter would turn these pages away: ${unusable}`)
  const target = join(out, "lambda")
  if (existsSync(target) && sameFolder(target, LAMBDAS))
    throw new Error(`${target} is the Lambdas' own source folder: use another`)
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, "edge.js"), edgeSource())
  rmSync(target, { recursive: true, force: true })
  mkdirSync(target)
  for (const [name, text] of Object.entries(lambdaFiles()))
    writeFileSync(join(out, "lambda", name), text)
  writeFileSync(join(out, "lambda", "pages.json"), `${JSON.stringify(pages)}\n`)
  return pages
}

// Stryker disable all: tested by running the script in a child process, which mutants don't reach
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const pages = build(process.argv[2])
  // Printed so a stale dist/ shows: the list is the site's pages as the last build left them.
  console.log(`${pages.length} pages from the built site:\n${pages.join("\n")}`)
}
// Stryker restore all
