import { describe, it, expect, beforeAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as crypto from "crypto"
import * as cheerio from "cheerio"
import fingerprints from "./fixtures/playbook-v2-sha256.json"

// The page at /initiative-playbook/v2/: the delivered files, in the site's own layout, kept out of search.

const DIST = path.join(process.cwd(), "dist")
const FOLDER = "initiative-playbook/v2"
const MARKUP = path.join(
  process.cwd(),
  "src/pages/initiative-playbook/_v2-markup.html"
)
const sha256 = (data: Buffer) =>
  crypto.createHash("sha256").update(data).digest("hex")
const filesBelow = (dir: string, prefix = ""): string[] =>
  fs
    .readdirSync(path.join(dir, prefix), { withFileTypes: true })
    .flatMap(entry =>
      entry.isDirectory()
        ? filesBelow(dir, `${prefix}${entry.name}/`)
        : [`${prefix}${entry.name}`]
    )
    .sort()

// The list names every delivered file. The page places the markup itself, and the page's own words come from
// share.json, so neither is served from public/.
const MARKUP_NAME = "markup.html"
const NOT_SERVED = new Set([MARKUP_NAME, "share.json"])
const listed: Record<string, string> = fingerprints
const served = Object.keys(listed)
  .filter(name => !NOT_SERVED.has(name))
  .sort()

describe("Initiative Playbook v2 page (Build Verification)", () => {
  let $: cheerio.CheerioAPI
  let sitemap: string

  beforeAll(() => {
    $ = cheerio.load(
      fs.readFileSync(path.join(DIST, FOLDER, "index.html"), "utf-8")
    )
    sitemap = fs
      .readdirSync(DIST)
      .filter(f => f.startsWith("sitemap-") && f.endsWith(".xml"))
      .map(f => fs.readFileSync(path.join(DIST, f), "utf8"))
      .join("\n")
  })

  describe("Given a visitor opens the page", () => {
    it("Then it sits in the site's layout, with one <main>", () => {
      expect($(".wrapper .sidebar .nav").length).toBe(1)
      expect($("main").length).toBe(1)
      expect($("main.content .ipb2").length).toBe(1)
      expect($("footer").length).toBe(1)
    })

    it("Then it carries the delivered markup's elements", () => {
      const markup = cheerio.load(fs.readFileSync(MARKUP, "utf-8"))
      const ids = (page: cheerio.CheerioAPI, scope: string) =>
        page(`${scope} [id]`)
          .map((_, el) => page(el).attr("id"))
          .get()
      expect(ids(markup, "body").length).toBeGreaterThan(10)
      expect(ids($, ".ipb2")).toEqual(ids(markup, "body"))
    })
  })

  describe("Given the page's <head>", () => {
    it("Then it asks search engines not to list the page", () => {
      expect($('head meta[name="robots"]').attr("content")).toBe("noindex")
    })

    it("Then it loads the three stylesheets in order, after the layout's own tags", () => {
      const hrefs = $('head link[rel="stylesheet"]')
        .map((_, el) => $(el).attr("href"))
        .get()
        .filter(href => href?.startsWith(`/${FOLDER}/`))
      expect(hrefs).toEqual([
        `/${FOLDER}/tokens.css`,
        `/${FOLDER}/host-map.css`,
        `/${FOLDER}/page.css`,
      ])
      const tags = $("head").children().toArray()
      const robots = tags.findIndex(el => $(el).is('meta[name="robots"]'))
      const ogSiteName = tags.findIndex(el =>
        $(el).is('meta[property="og:site_name"]')
      )
      expect(ogSiteName).toBeGreaterThan(-1)
      expect(robots).toBeGreaterThan(ogSiteName)
    })

    it("Then it runs its script as a module", () => {
      const script = $(`script[src="/${FOLDER}/page.js"]`)
      expect(script.length).toBe(1)
      expect(script.attr("type")).toBe("module")
    })

    it("Then it has a share image of its own, with a description", () => {
      expect($('meta[property="og:image"]').attr("content")).toBe(
        `https://daowolf.com/${FOLDER}/share-image.png`
      )
      expect(
        ($('meta[property="og:image:alt"]').attr("content") ?? "").length
      ).toBeGreaterThan(40)
    })
  })

  describe("Given the sitemap", () => {
    it("Then it lists the v1 page and leaves out v2", () => {
      expect(sitemap).toContain(
        "<loc>https://daowolf.com/initiative-playbook/</loc>"
      )
      expect(sitemap).not.toContain("/initiative-playbook/v2")
    })
  })

  describe("Given the files the page loads", () => {
    it("Then every stylesheet, script and image it names is in the build", () => {
      const loaded = [
        ...$("head link[rel=stylesheet], script[src]").map(
          (_, el) => $(el).attr("href") ?? $(el).attr("src")
        ),
        $('meta[property="og:image"]')
          .attr("content")
          ?.replace("https://daowolf.com", ""),
      ].filter((href): href is string => !!href?.startsWith("/"))
      expect(loaded.length).toBeGreaterThanOrEqual(5)
      for (const href of loaded)
        expect(fs.existsSync(path.join(DIST, href)), href).toBe(true)
    })

    it("Then the build holds exactly the delivered files, and each one's SHA-256 matches the list", () => {
      expect(
        filesBelow(path.join(DIST, FOLDER)).filter(f => f !== "index.html")
      ).toEqual(served)
      for (const name of served)
        expect(
          sha256(fs.readFileSync(path.join(DIST, FOLDER, name))),
          name
        ).toBe(listed[name])
    })

    it("Then the markup's SHA-256 matches the list", () => {
      expect(sha256(fs.readFileSync(MARKUP))).toBe(listed[MARKUP_NAME])
    })

    it("Then no delivered text file still holds a placeholder", () => {
      // The share image is the one binary file: its bytes can hold "{{" by chance, and it holds no text to fill in.
      for (const name of [...served, "index.html"].filter(
        f => !f.endsWith(".png")
      ))
        expect(
          fs.readFileSync(path.join(DIST, FOLDER, name), "utf8"),
          name
        ).not.toContain("{{")
      expect(fs.readFileSync(MARKUP, "utf8")).not.toContain("{{")
    })
  })
})
