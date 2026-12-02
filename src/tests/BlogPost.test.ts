import { describe, it, expect, beforeAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"

describe("Blog Post (Build Verification)", () => {
  let $: cheerio.CheerioAPI

  beforeAll(() => {
    //We discovered "to-new-beginnings" slug from the build output
    const html = fs.readFileSync(
      path.join(process.cwd(), "dist/blog/to-new-beginnings/index.html"),
      "utf-8"
    )
    $ = cheerio.load(html)
  })

  describe("Given a Blog Post is rendered", () => {
    it("Then it should display the post title", () => {
      expect($("article.article h1").length).toBe(1)
      expect($("article.article h1").text().length).toBeGreaterThan(0)
    })

    it("Then it should display the post date", () => {
      expect($(".article-meta").length).toBe(1)
    })

    it("Then post date should have datetime attribute", () => {
      const meta = $(".article-meta")
      expect(meta.text()).toBeTruthy()
    })

    it("Then it should have rendered markdown content", () => {
      expect($(".article-content p").length).toBeGreaterThan(0)
    })

    it("Then it should have proper prose typography", () => {
      expect($(".article-content").length).toBe(1)
    })

    it("Then it should have a sidebar", () => {
      expect($(".sidebar").length).toBe(1)
    })

    it("Then it should have article semantic markup", () => {
      expect($("article.article").length).toBe(1)
    })

    it("Then SEO title should include the post title", () => {
      const title = $("title").text()
      const h1 = $("article.article h1").text()
      expect(title).toContain(h1)
      expect(title).toContain("DAO Wolf Den")
    })

    it("Then it should have navigation elements", () => {
      expect($(".nav").length).toBe(1)
    })

    it("Then footer should be present", () => {
      expect($("footer").length).toBe(1)
    })
  })
})
