import { describe, it, expect, beforeAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"

describe("Homepage Integration (Build Verification)", () => {
  let $: cheerio.CheerioAPI

  beforeAll(() => {
    const html = fs.readFileSync(
      path.join(process.cwd(), "dist/index.html"),
      "utf-8"
    )
    $ = cheerio.load(html)
  })

  describe("Given the homepage is rendered", () => {
    it("Then navigation should have correct active state for Home", () => {
      const homeLink = $('.nav-list a[href="/"]')
      expect(homeLink.hasClass("active")).toBe(true)
    })

    it("Then should display hero section with author name", () => {
      expect($(".hero").length).toBe(1)
      expect($(".hero").text()).toContain("Oleg")
    })

    it("Then should display Latest Posts section", () => {
      expect($("h2.section-title").text()).toContain("Latest Posts")
    })

    it("Then should display a max of 3 posts on homepage", () => {
      const postItems = $(".post-item")
      expect(postItems.length).toBeLessThanOrEqual(3)
      expect(postItems.length).toBeGreaterThan(0)
    })

    it("Then posts should have dates", () => {
      const firstPost = $(".post-item").first()
      expect(firstPost.find(".post-date").length).toBe(1)
    })

    it("Then posts should have links", () => {
      const firstPostLink = $(".post-link").first()
      expect(firstPostLink.attr("href")).toMatch(/^\/blog\/[\w-]+\/?$/)
    })

    it("Then posts should have semantic Article markup", () => {
      const articles = $('[itemtype="http://schema.org/Article"]')
      expect(articles.length).toBeGreaterThan(0)
    })
  })
})
