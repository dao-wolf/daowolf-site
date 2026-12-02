import { describe, it, expect, beforeAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"

describe("Services Page (Build Verification)", () => {
  let $: cheerio.CheerioAPI

  beforeAll(() => {
    try {
      const html = fs.readFileSync(
        path.join(process.cwd(), "dist/services/index.html"),
        "utf-8"
      )
      $ = cheerio.load(html)
    } catch (e) {
      // If file not found, tests will fail gracefully later,
      // but we need $ specific for tests to run
      $ = cheerio.load("")
    }
  })

  describe("Given the Services page is rendered", () => {
    it("Then it should display the main title", () => {
      expect($("h2.section-title").text()).toContain("Services")
    })

    it("Then should match snapshot of Services section HTML", () => {
      const servicesHtml = $(".services-grid").html()
      expect(servicesHtml).toMatchSnapshot()
    })

    it("Then it should display 4 service cards", () => {
      expect($(".service-card").length).toBe(4)
    })

    it("Then it should display Training & Coaching", () => {
      expect($("h3").text()).toContain("Training & Coaching")
    })

    it("Then it should display Talks & Workshops", () => {
      expect($("h3").text()).toContain("Talks & Workshops")
    })

    it("Then it should display the CTA section", () => {
      expect($(".cta-section").length).toBe(1)
    })

    it("Then schemas should be present", () => {
      const service = $(".service-card").first()
      expect(service.attr("itemscope")).toBe("")
      expect(service.attr("itemtype")).toBe("http://schema.org/Service")
    })
  })
})
