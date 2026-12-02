// What a project's link preview shows, as a short hash: the name, purpose and drawn cover of its card on the
// built /projects/ page. `pnpm screenshots` stores it in scripts/og-images.json as it makes the images, and a
// test works it out again from the build, so a preview can't fall behind its card unnoticed.

import { createHash } from "node:crypto"
import * as cheerio from "cheerio"

/** @param {string} html the built /projects/ page @param {string} href the project's page */
export function ogFingerprint(html, href) {
  const $ = cheerio.load(html)
  const card = $(".project-card").filter(
    (_, el) => $(el).find(`h2 a[href="${href}"]`).length > 0
  )
  if (card.length !== 1)
    throw new Error(`/projects/ has ${card.length} cards linking to ${href}`)
  const shown = [
    card.find("h2").text(),
    card.find(".purpose").text(),
    card.find(".project-cover").html(),
  ]
  return createHash("sha256")
    .update(JSON.stringify(shown))
    .digest("hex")
    .slice(0, 16)
}
