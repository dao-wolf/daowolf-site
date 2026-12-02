import { describe, it, expect, beforeAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"

describe("SEO & Layout (Build Verification)", () => {
  let $: cheerio.CheerioAPI

  beforeAll(() => {
    // Load the built HTML file
    const html = fs.readFileSync(
      path.join(process.cwd(), "dist/index.html"),
      "utf-8"
    )
    $ = cheerio.load(html)
  })

  describe("Given the homepage is built", () => {
    it("Then it should have the correct title", () => {
      expect($("title").text()).toContain("DAO Wolf Den")
    })

    it("Then it should have a meta description", () => {
      const desc = $('meta[name="description"]').attr("content")
      expect(desc).toBeDefined()
      expect(desc?.length).toBeGreaterThan(10)
    })

    it("Then it should have a viewport meta tag", () => {
      const viewport = $('meta[name="viewport"]').attr("content")
      expect(viewport).toBeDefined()
      expect(viewport).toContain("width=device-width")
    })

    it("Then it should have Open Graph type", () => {
      expect($('meta[property="og:type"]').attr("content")).toBe("website")
    })

    it("Then it should have Open Graph URL", () => {
      const ogUrl = $('meta[property="og:url"]').attr("content")
      expect(ogUrl).toBeDefined()
    })

    it("Then it should have Open Graph title matching page title", () => {
      const ogTitle = $('meta[property="og:title"]').attr("content")
      const pageTitle = $("title").text()
      expect(ogTitle).toContain("DAO Wolf Den")
      expect(pageTitle).toContain(ogTitle || "")
    })

    it("Then it should have Open Graph description", () => {
      const ogDesc = $('meta[property="og:description"]').attr("content")
      expect(ogDesc).toBeDefined()
      expect(ogDesc?.length).toBeGreaterThan(10)
    })

    it("Then it should have Open Graph site name", () => {
      expect($('meta[property="og:site_name"]').attr("content")).toBe(
        "DAO Wolf Den"
      )
    })

    it("Then it should have Open Graph type for LinkedIn", () => {
      const ogType = $('meta[property="og:type"]').attr("content")
      expect(ogType).toBe("website")
    })

    it("Then it should have Open Graph URL for LinkedIn", () => {
      const ogUrl = $('meta[property="og:url"]').attr("content")
      expect(ogUrl).toBeDefined()
    })

    it("Then it should have a favicon", () => {
      const favicon = $('link[rel="icon"]').attr("href")
      expect(favicon).toBeDefined()
    })

    it("Then it should have UTF-8 charset", () => {
      const charset = $("meta[charset]").attr("charset")
      expect(charset).toBe("UTF-8")
    })

    it("Then it has no share image, so no image size or alt text either", () => {
      expect(
        $('meta[property^="og:image"], meta[name^="twitter:image"]').length
      ).toBe(0)
    })
  })

  describe("Given a page shares an image in its link preview", () => {
    const dist = path.join(process.cwd(), "dist")
    // Every built page that sets og:image, by its file under dist/
    let shared: (readonly [string, cheerio.CheerioAPI])[]

    beforeAll(() => {
      shared = (fs.readdirSync(dist, { recursive: true }) as string[])
        .filter(file => file.endsWith(".html"))
        .map(
          file =>
            [
              file,
              cheerio.load(fs.readFileSync(path.join(dist, file), "utf-8")),
            ] as const
        )
        .filter(([, page]) => page('meta[property="og:image"]').length > 0)
    })

    it("Then it gives the image's real width and height, so a preview can lay out before the image loads", () => {
      expect(shared.length).toBeGreaterThan(0)
      for (const [file, page] of shared) {
        const image = new URL(
          page('meta[property="og:image"]').attr("content")!
        )
        // A PNG starts with these 8 bytes, and its width and height are bytes 16 to 23 of its header
        const png = fs.readFileSync(path.join(dist, image.pathname))
        expect(png.subarray(0, 8).toString("hex"), file).toBe(
          "89504e470d0a1a0a"
        )
        expect(
          [
            page('meta[property="og:image:width"]').attr("content"),
            page('meta[property="og:image:height"]').attr("content"),
          ],
          file
        ).toEqual([`${png.readUInt32BE(16)}`, `${png.readUInt32BE(20)}`])
      }
    })

    it("Then it says what the image shows, for people who can't see it, in both the Open Graph and the X tags", () => {
      expect(shared.length).toBeGreaterThan(0)
      for (const [file, page] of shared) {
        const alt = page('meta[property="og:image:alt"]').attr("content")
        expect(alt?.length, file).toBeGreaterThan(40)
        expect(page('meta[name="twitter:image"]').attr("content"), file).toBe(
          page('meta[property="og:image"]').attr("content")
        )
        expect(
          page('meta[name="twitter:image:alt"]').attr("content"),
          file
        ).toBe(alt)
      }
    })
  })
})
