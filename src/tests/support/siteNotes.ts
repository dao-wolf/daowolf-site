// The Job Tracker post's source doc marks each fold-out with an italic note in square brackets that starts
// "[Note for the site, not post text." Those notes are for the site builder and must never reach a visitor.
// findSiteNotes() lists the built files that hold one, so a test can fail on any.

import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

export const SITE_NOTE_MARKER = "[Note for the site, not post text"

// Built text may have the words split by markup or line breaks, and cased differently: compare the words only.
const normalise = (text: string) =>
  text
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase()
const MARKER = normalise(SITE_NOTE_MARKER)

/** The files under `dir` (relative paths, sorted) whose text holds the marker. */
export function findSiteNotes(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter(file =>
      /\.(html|xml|js|mjs|css|json|txt|svg|webmanifest)$/.test(file)
    )
    .filter(file =>
      normalise(readFileSync(join(dir, file), "utf8")).includes(MARKER)
    )
    .sort()
}
