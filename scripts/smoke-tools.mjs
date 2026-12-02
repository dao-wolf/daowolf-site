// Checks that the live site serves every embedded tool exactly as this build made it (ADR 008), so a broken or
// stale tool page fails the deploy. The deploy job's "Smoke-test the live site" step runs it after the upload and
// the CloudFront invalidation. That job holds AWS credentials and installs nothing, so this file is all the repo
// code it runs: it imports Node's built-ins only, and reads everything else from dist.
//
//   node scripts/smoke-tools.mjs <site-url> [dist-dir]       dist-dir defaults to dist
//
// For each tool in the build (a folder in dist/tools/, or a /tools/<tool>/ that a page loads):
//   - its pages are the HTML files in dist that load /tools/<tool>/<version>/, so the check follows a page that
//     moves. They, and any Astro redirect pages in dist that forward to them, answer 200 with must-revalidate
//     and the same bytes as in dist;
//   - every file in dist/tools/<tool>/<version>/ answers 200 with immutable and the same bytes as in dist.
// It prints one line per check and exits 1 if any fails.

import { createHash } from "node:crypto"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex")
const short = hash => hash.slice(0, 12)
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

// Every file under dir, as paths relative to it, in name order.
function filesUnder(dir) {
  const entries = readdirSync(dir, { withFileTypes: true })
  entries.sort((a, b) => a.name.localeCompare(b.name))
  return entries.flatMap(entry =>
    entry.isDirectory()
      ? filesUnder(join(dir, entry.name)).map(file => `${entry.name}/${file}`)
      : [entry.name]
  )
}

// The folders in dir, in name order; none if dir doesn't exist.
const subfolders = dir =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true })
        .filter(entry => entry.isDirectory())
        .map(entry => entry.name)
        .sort()
    : []

// The one version folder copy-tools.mjs made in dist/tools/<tool>/.
function builtVersion(dist, tool) {
  const dir = join(dist, "tools", tool)
  const versions = subfolders(dir)
  if (versions.length !== 1)
    throw new Error(
      `expected one version folder in ${dir}, found ${versions.join(", ") || "none"}`
    )
  return versions[0]
}

// The address of a built HTML file: a/index.html is /a/.
const address = file => `/${file.replace(/(^|\/)index\.html$/, "$1")}`
const trimSlash = path => path.replace(/\/$/, "")

// Every page in dist outside tools/, with its address and bytes.
function builtPages(dist) {
  return filesUnder(dist)
    .filter(file => file.endsWith(".html") && !file.startsWith("tools/"))
    .map(file => ({
      path: address(file),
      html: readFileSync(join(dist, file)),
    }))
}

// Each tool in the build: copy-tools.mjs makes a dist/tools/<tool>/ folder for every TOOLS entry, and a tool a
// page loads (src="/tools/<tool>/..." or href=) counts too, so a page whose tool didn't reach dist fails.
const TOOL_REFERENCE = /(?:src|href)="\/tools\/([\w.-]+)\//g
export function toolsInBuild(dist) {
  const loaded = builtPages(dist).flatMap(page =>
    [...page.html.toString().matchAll(TOOL_REFERENCE)].map(match => match[1])
  )
  return [...new Set([...subfolders(join(dist, "tools")), ...loaded])].sort()
}

// The tool page an Astro redirect page (astro.config.mjs `redirects`) forwards to, if it is one.
const REFRESH = /<meta\s+http-equiv="refresh"\s+content="\d+;\s*url=([^"]+)"/i
function forwardsTo(page, toolPages) {
  const match = REFRESH.exec(page.html.toString())
  if (!match) return undefined
  const to = trimSlash(new URL(match[1], "https://site.invalid").pathname)
  return toolPages.find(toolPage => trimSlash(toolPage.path) === to)
}

const pageCheck = (page, note = "") => ({
  path: page.path,
  directive: "must-revalidate",
  sha256: sha256(page.html),
  note,
})

function redirectChecks(pages, toolPages) {
  return pages.flatMap(page => {
    const to = forwardsTo(page, toolPages)
    return to ? [pageCheck(page, `forwards to ${to.path}`)] : []
  })
}

// What to check for one tool: the pages that load it, the pages that forward to those, then each of its
// files. Throws when the build can't say.
export function toolChecks(dist, tool) {
  const version = builtVersion(dist, tool)
  const base = `/tools/${tool}/${version}/`
  const pages = builtPages(dist)
  const toolPages = pages.filter(page => page.html.includes(base))
  if (toolPages.length === 0)
    throw new Error(`no page in the build loads ${base}`)
  const files = filesUnder(join(dist, base))
  if (files.length === 0) throw new Error(`${join(dist, base)} has no files`)
  const fileCheck = file => ({
    path: base + file,
    directive: "immutable",
    sha256: sha256(readFileSync(join(dist, base, file))),
  })
  return [
    ...toolPages.map(page => pageCheck(page)),
    ...redirectChecks(pages, toolPages),
    ...files.map(fileCheck),
  ]
}

const hasDirective = (header, directive) =>
  (header ?? "")
    .split(",")
    .some(part => part.trim().toLowerCase() === directive)

// What's wrong with a live answer, given what dist holds; empty when nothing is.
function compare(live, expected) {
  if (live.error) return [`request failed: ${live.error}`]
  if (live.status !== 200) return [`answered ${live.status}, not 200`]
  const problems = []
  if (!hasDirective(live.cacheControl, expected.directive))
    problems.push(
      `Cache-Control is "${live.cacheControl ?? ""}", without ${expected.directive}`
    )
  const actual = sha256(live.body)
  if (actual !== expected.sha256)
    problems.push(
      `differs from dist: sha256 ${short(actual)}, expected ${short(expected.sha256)}`
    )
  return problems
}

// A redirect counts as a failure, as in the curl checks: the page must answer at its own address.
// A request that hangs gives up after timeoutMs, rather than holding the deploy for minutes.
async function fetchLive(url, { fetch, timeoutMs }) {
  try {
    const response = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    })
    const body = Buffer.from(await response.arrayBuffer())
    const cacheControl = response.headers.get("cache-control")
    return { status: response.status, cacheControl, body }
  } catch (error) {
    return { error: error.cause?.code ?? error.message }
  }
}

// Retries while CloudFront's edges catch up with the invalidation, doubling the wait each time.
async function checkLive(url, expected, options) {
  for (let attempt = 1; ; attempt++) {
    const problems = compare(await fetchLive(url, options), expected)
    if (problems.length === 0 || attempt >= options.attempts) return problems
    await sleep(options.delayMs * 2 ** (attempt - 1))
  }
}

// Each tool's checks, or the reason it can't be checked.
function plan(dist) {
  return toolsInBuild(dist).flatMap(tool => {
    try {
      return toolChecks(dist, tool)
    } catch (error) {
      return [{ tool, error: error.message }]
    }
  })
}

async function run(check, origin, options) {
  if (check.error) return { where: check.tool, problems: [check.error] }
  const url = origin + encodeURI(check.path)
  return { where: url, check, problems: await checkLive(url, check, options) }
}

const passed = check =>
  [
    `200, ${check.directive}`,
    `sha256 ${short(check.sha256)} as in dist`,
    check.note,
  ]
    .filter(Boolean)
    .join(", ")

const line = ({ where, check, problems }) =>
  problems.length > 0
    ? `::error::${where}: ${problems.join("; ")}`
    : `ok ${where}: ${passed(check)}`

const summary = (failed, total) => {
  if (failed > 0) return `${failed} of ${total} tool checks failed.`
  if (total === 0) return "No tools in the build, so nothing to check."
  return `All ${total} tool checks passed.`
}

// Runs every check, logging one line each, and resolves to the failures (none when the site is right).
// Five attempts wait 2, 4, 8 and 16 s between them: about 30 s for a check that keeps failing.
export async function smokeTools({
  site,
  dist,
  fetch = globalThis.fetch,
  attempts = 5,
  delayMs = 2000,
  timeoutMs = 10_000,
  log = console.log,
}) {
  const origin = site.replace(/\/+$/, "")
  const options = { fetch, attempts, delayMs, timeoutMs }
  const results = []
  for (const check of plan(dist)) {
    const result = await run(check, origin, options)
    log(line(result))
    results.push(result)
  }
  const failures = results.filter(result => result.problems.length > 0)
  log(summary(failures.length, results.length))
  return failures
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [site, dist = "dist"] = process.argv.slice(2)
  if (!site) {
    console.error("Usage: node scripts/smoke-tools.mjs <site-url> [dist-dir]")
    process.exit(2)
  }
  const failures = await smokeTools({ site, dist })
  process.exitCode = failures.length === 0 ? 0 : 1
}
