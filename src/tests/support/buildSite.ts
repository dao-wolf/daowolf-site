// Builds the site into a temporary folder with JOB_SEARCH_DATA set, so a test chooses which data file (or none)
// the job tracker page sees. The real dist/ and src/data/ are never touched.

import { execFileSync } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

export const FIXTURE = join(process.cwd(), "src/tests/fixtures/job-search.json")

// Astro builds share .astro/.prerender, so two at once (two test workers) break each other. mkdir is atomic,
// so the folder works as a lock; one left behind by a killed run is taken over after ten minutes.
const LOCK = join(tmpdir(), "daowolf-site-build.lock")
const pause = (ms: number) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

function whileLocked<T>(work: () => T): T {
  for (;;) {
    try {
      mkdirSync(LOCK)
      break
    } catch {
      const since = statSync(LOCK, { throwIfNoEntry: false })?.mtimeMs
      if (since !== undefined && Date.now() - since > 600_000)
        rmSync(LOCK, { recursive: true, force: true })
      pause(500)
    }
  }
  try {
    return work()
  } finally {
    rmSync(LOCK, { recursive: true, force: true })
  }
}

// Every build rewrites this file, which is tracked in git, and it lists the blog's MDX posts: a build that loads
// the test fixtures would leave the stand-in post in it. Put it back as it was, inside the lock.
const CONTENT_MODULES = join(process.cwd(), ".astro/content-modules.mjs")

function leavingContentModules<T>(work: () => T): T {
  const before = existsSync(CONTENT_MODULES)
    ? readFileSync(CONTENT_MODULES)
    : undefined
  try {
    return work()
  } finally {
    if (before !== undefined) writeFileSync(CONTENT_MODULES, before)
  }
}

/** `extraEnv` adds to the build's environment, for example { BLOG_TEST_FIXTURES: "1" } to also render _fixtures/. */
export function buildSite(
  dataFile: string,
  extraEnv: Record<string, string> = {}
): string {
  const outDir = mkdtempSync(join(tmpdir(), "daowolf-site-"))
  const { GA_TRACKING_ID: _analytics, ...env } = process.env
  try {
    whileLocked(() =>
      leavingContentModules(() =>
        execFileSync(
          process.execPath,
          ["node_modules/astro/bin/astro.mjs", "build", "--outDir", outDir],
          {
            env: { ...env, ...extraEnv, JOB_SEARCH_DATA: dataFile },
            stdio: "pipe",
          }
        )
      )
    )
  } catch (error) {
    // A failed build leaves nothing behind in the temporary folder
    rmSync(outDir, { recursive: true, force: true })
    throw error
  }
  return outDir
}
