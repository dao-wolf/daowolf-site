// Serves the build with `astro preview` on whatever port is free, unless BASE_URL names a deployed site.
// The port comes from the server, never a fixed number: another checkout's preview may hold one, and Astro
// then quietly moves to the next.

import { preview } from "astro"
import { builtPages, DIST } from "./site"

function pagesInBuild() {
  const pages = builtPages()
  if (pages.length === 0)
    throw new Error(`No pages in ${DIST}/: run \`pnpm build\` first`)
  return pages
}

export default async function globalSetup() {
  const pages = pagesInBuild()
  // A deployed build has the analytics tag; fixtures.ts answers its calls.
  if (process.env.BASE_URL) return
  // Local and PR builds are made without GA_TRACKING_ID, as the pre-commit hook expects.
  const tagged = pages.find(page => page.html.includes("googletagmanager"))
  if (tagged)
    throw new Error(
      `${DIST}${tagged.path} has the analytics tag: rebuild without GA_TRACKING_ID`
    )
  const server = await preview({ root: process.cwd(), logLevel: "warn" })
  process.env.BASE_URL = `http://localhost:${server.port}`
  process.env.E2E_LOCAL_BUILD = "1" // fixtures.ts: no analytics calls allowed
  return () => server.stop()
}
