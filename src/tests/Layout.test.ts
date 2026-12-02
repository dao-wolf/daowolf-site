import { describe, it, expect, beforeAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"

describe("Layout Component (Build Verification)", () => {
  let $: cheerio.CheerioAPI

  beforeAll(() => {
    const html = fs.readFileSync(
      path.join(process.cwd(), "dist/index.html"),
      "utf-8"
    )
    $ = cheerio.load(html)
  })

  describe("Given the layout is rendered", () => {
    it("Then should render page structure with sidebar and main", () => {
      expect($(".sidebar").length).toBe(1)
      expect($(".content").length).toBe(1)
    })

    it("Then should have navigation", () => {
      expect($(".nav").length).toBe(1)
    })

    it("Then should have proper semantic structure", () => {
      const wrapper = $(".wrapper")
      expect(wrapper.length).toBe(1)
    })

    it("Then should have footer with current year", () => {
      const footer = $("footer")
      expect(footer.length).toBe(1)
      expect(footer.text()).toContain(new Date().getFullYear().toString())
    })
  })

  describe("Given LinkedIn is configured", () => {
    it("Then should display LinkedIn social link", () => {
      const linkedInLink = $('.social a[href*="linkedin.com"]')
      expect(linkedInLink.length).toBe(1)
      expect(linkedInLink.attr("href")).toContain("daowolf")
    })
  })

  describe("Given mobile menu", () => {
    it("Then should have checkbox toggle for No-JS support", () => {
      const toggle = $('input#sidebar-toggle[type="checkbox"]')
      expect(toggle.length).toBe(1)
    })

    it("Then toggle should have proper labels", () => {
      const labels = $('label[for="sidebar-toggle"]')
      // Multiple labels (hamburger, close, overlay)
      expect(labels.length).toBeGreaterThan(0)
    })
  })
})
