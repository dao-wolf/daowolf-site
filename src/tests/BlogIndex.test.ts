import { describe, it, expect, beforeAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"

describe("Blog Index (Build Verification)", () => {
  let $: cheerio.CheerioAPI

  beforeAll(() => {
    const html = fs.readFileSync(
      path.join(process.cwd(), "dist/blog/index.html"),
      "utf-8"
    )
    $ = cheerio.load(html)
  })

  describe("Given the Blog Index is rendered", () => {
    it("Then it should have the correct page title", () => {
      expect($("h1.section-title").text()).toContain("Blog")
    })

    it("Then it should display the list of posts", () => {
      expect($(".posts-list li").length).toBeGreaterThan(0)
    })

    it("Then posts should have a title and date", () => {
      const firstPost = $(".posts-list li").first()
      expect(firstPost.find(".post-title").text()).toBeTruthy()
      expect(firstPost.find(".post-date").text()).toBeTruthy()
    })

    it("Then posts should link to the correct slug", () => {
      const firstLink = $(".posts-list a").first()
      // Expecting /blog/slug/ format
      expect(firstLink.attr("href")).toMatch(/^\/blog\/[\w-]+\/?$/)
    })

    it("Then the Blog link in navigation should be active", () => {
      expect($('.nav-list a[href="/blog"]').hasClass("active")).toBe(true)
    })
  })
})
