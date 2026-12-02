import { describe, it, expect, beforeAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"

describe("CTA Section (Build Verification)", () => {
  let $: cheerio.CheerioAPI

  beforeAll(() => {
    const html = fs.readFileSync(
      path.join(process.cwd(), "dist/index.html"),
      "utf-8"
    )
    $ = cheerio.load(html)
  })

  describe("Given the Homepage is rendered", () => {
    it("Then should render the CTA section", () => {
      expect($(".cta-section").length).toBe(1)
    })

    it("Then should match snapshot of CTA HTML structure", () => {
      const ctaHtml = $(".cta-section").html()
      expect(ctaHtml).toMatchSnapshot()
    })

    it("Then should display the default title", () => {
      expect($(".cta-section h2").text()).toContain("Let's Work Together")
    })

    it("Then should have a LinkedIn connection button", () => {
      const btn = $(".cta-section .btn-primary")
      expect(btn.length).toBeGreaterThan(0)
      expect(btn.attr("href")).toContain("linkedin.com/in/daowolf")
    })
  })
})
