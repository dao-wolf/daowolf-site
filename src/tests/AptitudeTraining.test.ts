import { describe, it, expect, beforeAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import { createHash } from "crypto"
import * as cheerio from "cheerio"
import { toolPackage } from "../../scripts/copy-tools.mjs"

const sha256 = (file: string) =>
  createHash("sha256").update(fs.readFileSync(file)).digest("hex")

describe("Aptitude Training page (Build Verification)", () => {
  let $: cheerio.CheerioAPI

  beforeAll(() => {
    try {
      $ = cheerio.load(
        fs.readFileSync(
          path.join(
            process.cwd(),
            "dist",
            "projects/aptitude-training/index.html"
          ),
          "utf-8"
        )
      )
    } catch {
      $ = cheerio.load("")
    }
  })

  describe("Given a visitor opens the page", () => {
    it("Then it shows the title and the practice-only disclaimer", () => {
      // Every site page also has h1s in the sidebar (Hero, Profile): check the article's own.
      expect($("article h1").length).toBe(1)
      expect($("article h1").text()).toContain("Aptitude Training")
      const privacy = $(".privacy").text().replace(/\s+/g, " ")
      expect(privacy).toContain("doesn't predict")
      expect(privacy).toContain("nothing you answer is sent anywhere")
      expect(privacy).not.toContain("no tracking")
    })

    it("Then it embeds the app with a no-JavaScript fallback", () => {
      const app = $("aptitude-training")
      expect(app.length).toBe(1)
      // Embedded: the page has the only main heading, so the app drops its own.
      expect(app.attr("embedded")).toBeDefined()
      expect($("aptitude-training .fallback").text()).toContain(
        "needs JavaScript"
      )
    })

    it("Then it links to the wrong-answer report form", () => {
      const links = $("a")
        .map((_, a) => $(a).attr("href"))
        .get()
      expect(links).toContain(
        "https://github.com/dao-wolf/aptitude-training/issues/new?template=wrong-answer.yml"
      )
    })
  })

  describe("Given the app's npm package, pinned in pnpm-lock.yaml (ADR 008)", () => {
    const { dir, version } = toolPackage("aptitude-training")

    it("Then the page loads it from a folder named after the installed version", () => {
      expect(
        $(
          `script[type="module"][src="/tools/aptitude-training/${version}/aptitude-training.js"]`
        ).length
      ).toBe(1)
    })

    it("Then neither the page nor the app names a test publisher", () => {
      // The questions live in the app's script, so check that too.
      const script = fs.readFileSync(
        path.join(dir, "aptitude-training.js"),
        "utf-8"
      )
      expect($("article").length).toBe(1)
      for (const text of [$("body").text(), script])
        for (const name of ["ccat", "criteria corp", "shl", "saville"])
          expect(text.toLowerCase().includes(name), name).toBe(false)
    })

    it("Then the built site serves the package's files byte for byte", () => {
      // The script loads its stylesheet from next to itself, so both must be there.
      const files = fs.readdirSync(dir)
      expect(files).toEqual(
        expect.arrayContaining([
          "aptitude-training.js",
          "aptitude-training.css",
        ])
      )
      for (const file of files)
        expect(
          sha256(
            path.join(
              process.cwd(),
              "dist/tools/aptitude-training",
              version,
              file
            )
          ),
          file
        ).toBe(sha256(path.join(dir, file)))
    })
  })
})
