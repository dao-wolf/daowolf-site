import { describe, it, expect, beforeAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"
import { toolPackage } from "../../scripts/copy-tools.mjs"

// What the built site tells search engines about its pages: where the sitemap is, and when each page last changed.
// A page gets a date only where the page, or the file it is built from, says one. Each date below is checked
// against what the built page shows, never against the code that wrote it.

const DIST = path.join(process.cwd(), "dist")
const SITE = "https://daowolf.com"

const readDist = (file: string) =>
  fs.readFileSync(path.join(DIST, file), "utf8")
const page = (file: string) => cheerio.load(readDist(file))

// "November 18, 2026" and "28 October 2026" → "2026-11-18" and "2026-10-28"
const isoOf = (shown: string) =>
  new Date(`${shown.trim()} UTC`).toISOString().slice(0, 10)
const datesShown = ($: cheerio.CheerioAPI, selector: string) =>
  $(selector)
    .map((_, el) => isoOf($(el).text()))
    .get()
const newest = (dates: string[]) => [...dates].sort().at(-1)
// A post's date opens its "November 18, 2026 · 24 min read" line
const postDate = ($: cheerio.CheerioAPI) =>
  isoOf($(".article-meta").text().split("·")[0])

describe("The sitemap and its dates (Build Verification)", () => {
  let lastmod: Map<string, string | undefined>

  beforeAll(() => {
    const names = fs
      .readdirSync(DIST)
      .filter(f => f.startsWith("sitemap-") && f.endsWith(".xml"))
    const $ = cheerio.load(names.map(name => readDist(name)).join(""), {
      xml: true,
    })
    lastmod = new Map(
      $("url")
        .map((_, el) => ({
          loc: $(el).children("loc").text(),
          date: $(el).children("lastmod").text() || undefined,
        }))
        .get()
        .map(({ loc, date }) => [loc, date] as const)
    )
  })

  // The sitemap library writes a day as midnight UTC ("2026-11-18T00:00:00.000Z"), so a page's day is its first ten characters
  const dateOf = (route: string) => lastmod.get(`${SITE}${route}`)?.slice(0, 10)
  const routesMatching = (pattern: RegExp) =>
    [...lastmod.keys()]
      .map(url => url.replace(SITE, ""))
      .filter(route => pattern.test(route))

  describe("Given robots.txt", () => {
    it("Then it points to the sitemap and still lets every crawler in", () => {
      const lines = readDist("robots.txt").split("\n")
      expect(lines).toContain(`Sitemap: ${SITE}/sitemap-index.xml`)
      expect(lines).toContain("User-agent: *")
      expect(lines).toContain("Disallow:")
    })

    it("Then the sitemap it points to exists", () => {
      expect(fs.existsSync(path.join(DIST, "sitemap-index.xml"))).toBe(true)
    })
  })

  describe("Given a blog post", () => {
    it("Then its date is the date the post shows", () => {
      const posts = routesMatching(/^\/blog\/(?!category\/)[^/]+\/$/)
      expect(posts).toHaveLength(3)
      for (const route of posts)
        expect(dateOf(route)).toBe(postDate(page(`${route}index.html`)))
    })
  })

  describe("Given the blog and its category pages", () => {
    it("Then the blog's date is its newest post's date", () => {
      const shown = datesShown(
        page("blog/index.html"),
        ".post-date, .featured-date"
      )
      expect(shown.length).toBeGreaterThanOrEqual(3)
      expect(dateOf("/blog/")).toBe(newest(shown))
    })

    it("Then each category page's date is the newest post it lists", () => {
      const categories = routesMatching(/^\/blog\/category\//)
      expect(categories).toHaveLength(3)
      for (const route of categories) {
        const shown = datesShown(page(`${route}index.html`), ".post-date")
        expect(shown.length).toBeGreaterThanOrEqual(1)
        expect(dateOf(route)).toBe(newest(shown))
      }
    })
  })

  describe("Given the privacy page", () => {
    it("Then its date is the date it says it was last updated", () => {
      const shown = page("privacy/index.html")(".privacy-updated").text()
      expect(shown).toMatch(/^Last updated \d{1,2} [A-Z][a-z]+ \d{4}$/)
      expect(dateOf("/privacy/")).toBe(
        isoOf(shown.replace("Last updated ", ""))
      )
    })
  })

  describe("Given System Design Quest's page", () => {
    it("Then its date is the build date its package records", () => {
      const { dir } = toolPackage("system-design-quest")
      const { built } = JSON.parse(
        fs.readFileSync(path.join(dir, "chapters.json"), "utf8")
      )
      expect(built).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(dateOf("/projects/system-design-quest/")).toBe(built)
    })
  })

  describe("Given a page with no date of its own", () => {
    it("Then the sitemap lists it with no date", () => {
      for (const route of [
        "/",
        "/services/",
        "/initiative-playbook/",
        "/job-tracker/",
        "/projects/",
        "/projects/aptitude-training/",
      ]) {
        expect(lastmod.has(`${SITE}${route}`)).toBe(true)
        expect(dateOf(route)).toBeUndefined()
      }
    })
  })

  describe("Given every date in the sitemap", () => {
    it("Then each is a day at midnight UTC, and only the nine dated pages have one", () => {
      const dated = [...lastmod].filter(([, date]) => date !== undefined)
      expect(dated).toHaveLength(9)
      for (const [, date] of dated)
        expect(date).toMatch(/^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/)
    })
  })

  describe("Given the sitemap index", () => {
    it("Then its one date is the newest page date, never the build date", () => {
      const $ = cheerio.load(readDist("sitemap-index.xml"), { xml: true })
      const written = $("sitemap > lastmod")
        .map((_, el) => $(el).text().slice(0, 10))
        .get()
      const days = [...lastmod.values()].flatMap(date =>
        date ? [date.slice(0, 10)] : []
      )
      expect(written).toEqual([newest(days)])
    })
  })

  describe("Given the Playbook v2 page", () => {
    it("Then the sitemap still leaves it out", () => {
      expect([...lastmod.keys()].some(url => url.includes("/v2"))).toBe(false)
    })
  })
})
