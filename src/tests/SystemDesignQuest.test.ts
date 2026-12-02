import { describe, it, expect, beforeAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import { createHash } from "crypto"
import * as cheerio from "cheerio"
import { toolPackage } from "../../scripts/copy-tools.mjs"

const sha256 = (file: string) =>
  createHash("sha256").update(fs.readFileSync(file)).digest("hex")

const dist = (file: string) => path.join(process.cwd(), "dist", file)

describe("System Design Quest page (Build Verification)", () => {
  let $: cheerio.CheerioAPI

  beforeAll(() => {
    try {
      $ = cheerio.load(
        fs.readFileSync(
          dist("projects/system-design-quest/index.html"),
          "utf-8"
        )
      )
    } catch {
      $ = cheerio.load("")
    }
  })

  // The page moved under /projects/ on 28 Oct 2026. Oleg: the old address
  // redirects permanently and the redirect is never removed.
  describe("Given someone follows the page's first address, /system-design-quest", () => {
    it("Then it forwards them to /projects/system-design-quest", () => {
      const file = dist("system-design-quest/index.html")
      expect(fs.existsSync(file)).toBe(true)
      const html = fs.readFileSync(file, "utf-8")
      // A static site can't send a 301: Astro writes a page that forwards at once
      expect(html).toMatch(
        /http-equiv="refresh"[^>]*url=\/projects\/system-design-quest\/"/
      )
      expect(html).toMatch(
        /rel="canonical" href="https:\/\/daowolf\.com\/projects\/system-design-quest\/"/
      )
    })
  })

  describe("Given a visitor opens the page", () => {
    it("Then it shows the title and says nothing typed leaves the browser", () => {
      // Every site page also has h1s in the sidebar (Hero, Profile): check the article's own.
      expect($("article h1").length).toBe(1)
      expect($("article h1").text()).toContain("System Design Quest")
      expect($(".privacy").text().replace(/\s+/g, " ")).toContain(
        "nothing you type is sent anywhere"
      )
    })

    it("Then it embeds the game in static mode, with a no-JavaScript fallback", () => {
      const game = $("system-design-quest")
      expect(game.length).toBe(1)
      expect(game.attr("static")).toBeDefined()
      expect($("system-design-quest .fallback").text()).toContain(
        "needs JavaScript"
      )
    })

    it("Then it links to the wrong-answer report form", () => {
      const links = $("a")
        .map((_, a) => $(a).attr("href"))
        .get()
      expect(links).toContain(
        "https://github.com/dao-wolf/system-design-quest/issues/new?template=wrong-answer.yml"
      )
    })
  })

  describe("Given the game's npm package, pinned in pnpm-lock.yaml (ADR 008)", () => {
    const { dir, version } = toolPackage("system-design-quest")

    it("Then the page loads it from a folder named after the installed version", () => {
      expect(
        $(
          `script[type="module"][src="/tools/system-design-quest/${version}/element.js"]`
        ).length
      ).toBe(1)
    })

    it("Then the built site serves the package's files byte for byte", () => {
      const files = fs.readdirSync(dir).filter(f => f !== "index.html")
      expect(files).toContain("element.js")
      for (const file of files)
        expect(
          sha256(
            path.join(
              process.cwd(),
              "dist/tools/system-design-quest",
              version,
              file
            )
          ),
          file
        ).toBe(sha256(path.join(dir, file)))
    })
  })
})
