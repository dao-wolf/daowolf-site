// Serves a build of the site that also renders the blog's stand-in post (src/content/blog/_fixtures/), which only a
// test build with BLOG_TEST_FIXTURES=1 loads. The build goes into a temporary folder, so the stand-in never reaches
// dist/. A spec uses it to run its browser tests against a post with the blog features, before the real post exists.

import { preview } from "astro"
import { rmSync } from "node:fs"
import { buildSite, FIXTURE } from "../src/tests/support/buildSite"

export const STAND_IN = "/blog/section-nav-stand-in/"

/** True in the run against the deployed site (global-setup.ts sets E2E_LOCAL_BUILD only when it serves dist/). */
export const isLiveRun = !process.env.E2E_LOCAL_BUILD

/** Builds the site with the stand-in post (plus `extraEnv`), serves it, and calls `use` with its address. */
export async function serveStandIn(
  use: (url: string) => Promise<void>,
  extraEnv: Record<string, string> = {}
) {
  const outDir = buildSite(FIXTURE, { BLOG_TEST_FIXTURES: "1", ...extraEnv })
  try {
    const server = await preview({
      root: process.cwd(),
      outDir,
      logLevel: "warn",
    })
    try {
      await use(`http://localhost:${server.port}`)
    } finally {
      await server.stop()
    }
  } finally {
    rmSync(outDir, { recursive: true, force: true })
  }
}
