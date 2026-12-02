import { describe, it, expect, beforeAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"

describe("Hero Component (Build Verification)", () => {
  let $: cheerio.CheerioAPI

  beforeAll(() => {
    // We assume pnpm build has run
    const html = fs.readFileSync(
      path.join(process.cwd(), "dist/index.html"),
      "utf-8"
    )
    $ = cheerio.load(html)
  })

  describe("Given the Homepage is rendered", () => {
    it("Then should render the Hero section", () => {
      expect($(".hero").length).toBe(1)
    })

    it("Then should match snapshot of Hero HTML structure", () => {
      const heroHtml = $(".hero").html()
      expect(heroHtml).toMatchSnapshot()
    })

    it("Then should display the correct greeting", () => {
      expect($(".hero-greeting").text()).toContain("Welcome to my digital den")
    })

    it("Then hero title should have proper role text", () => {
      const heroText = $(".hero-title").text()
      expect(heroText).toContain("Technology Enthusiast")
      expect(heroText).toContain("Product Builder")
    })

    it("Then should display the subtitle/summary", () => {
      const subtitle = $(".hero-subtitle")
      expect(subtitle.length).toBe(1)
      expect(subtitle.text().length).toBeGreaterThan(20)
    })

    it("Then should have a link to Services", () => {
      const btn = $(".hero .btn-primary")
      expect(btn.attr("href")).toBe("/services")
      expect(btn.text()).toContain("View Services")
    })

    it("Then should have a LinkedIn button", () => {
      const btn = $(".hero .btn-secondary")
      expect(btn.attr("href")).toContain("linkedin.com/in/daowolf")
      expect(btn.attr("target")).toBe("_blank")
    })

    it("Then LinkedIn link should have security attributes", () => {
      const btn = $(".hero .btn-secondary")
      expect(btn.attr("rel")).toContain("noopener")
    })
  })
})
