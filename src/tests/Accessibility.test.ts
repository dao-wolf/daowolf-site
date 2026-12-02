import { describe, it, expect, beforeAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"

/**
 * Accessibility (a11y) Tests
 *
 * Essential WCAG compliance checks for semantic HTML and accessibility.
 */

describe("Accessibility (Build Verification)", () => {
  let $homepage: cheerio.CheerioAPI
  let $blogPost: cheerio.CheerioAPI

  beforeAll(() => {
    const homepageHtml = fs.readFileSync(
      path.join(process.cwd(), "dist/index.html"),
      "utf-8"
    )
    $homepage = cheerio.load(homepageHtml)

    const blogPostHtml = fs.readFileSync(
      path.join(process.cwd(), "dist/blog/to-new-beginnings/index.html"),
      "utf-8"
    )
    $blogPost = cheerio.load(blogPostHtml)
  })

  describe("Given semantic HTML structure", () => {
    it("Then pages should have navigation landmark", () => {
      const nav = $homepage("nav, [role='navigation']")
      expect(nav.length).toBeGreaterThan(0)
    })

    it("Then pages should have footer", () => {
      const footer = $homepage("footer")
      expect(footer.length).toBeGreaterThan(0)
    })

    it("Then blog posts should use article element", () => {
      const articles = $blogPost("article")
      expect(articles.length).toBeGreaterThan(0)
    })

    it("Then html should have lang attribute", () => {
      const lang = $homepage("html").attr("lang")
      expect(lang).toBeDefined()
      expect(lang!.length).toBeGreaterThanOrEqual(2)
    })
  })

  describe("Given images must have alt text", () => {
    it("Then all images should have alt attributes", () => {
      const images = $homepage("img")
      images.each((_, img) => {
        const alt = $homepage(img).attr("alt")
        expect(alt).toBeDefined()
      })
    })
  })

  describe("Given interactive elements must be accessible", () => {
    it("Then buttons should have accessible names", () => {
      const buttons = $homepage("button, .btn, [role='button']")
      buttons.each((_, button) => {
        const text = $homepage(button).text().trim()
        const ariaLabel = $homepage(button).attr("aria-label")
        expect(text.length > 0 || ariaLabel).toBe(true)
      })
    })

    it("Then external links should have rel=noopener", () => {
      const externalLinks = $homepage('a[target="_blank"]')
      externalLinks.each((_, link) => {
        const rel = $homepage(link).attr("rel")
        expect(rel).toContain("noopener")
      })
    })
  })

  describe("Given document structure", () => {
    it("Then page should have descriptive title", () => {
      const title = $homepage("title").text()
      expect(title.length).toBeGreaterThan(0)
      expect(title).not.toBe("Untitled")
    })

    it("Then meta viewport should not disable zoom", () => {
      const viewport = $homepage('meta[name="viewport"]').attr("content")
      if (viewport) {
        expect(viewport).not.toContain("user-scalable=no")
      }
    })
  })
})
