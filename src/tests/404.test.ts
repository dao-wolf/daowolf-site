import { describe, it, expect, beforeAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"

describe("404 Page (Build Verification)", () => {
  let $: cheerio.CheerioAPI

  beforeAll(() => {
    try {
      const html = fs.readFileSync(
        path.join(process.cwd(), "dist/404.html"),
        "utf-8"
      )
      $ = cheerio.load(html)
    } catch (e) {
      $ = cheerio.load("")
    }
  })

  describe("Given the 404 page is rendered", () => {
    it("Then it should display the 404 code", () => {
      expect($(".not-found-code").text()).toContain("404")
    })

    it("Then it should display Page Not Found heading", () => {
      expect($("h1").text()).toContain("Page Not Found")
    })

    it("Then it should have a Return Home button", () => {
      const btn = $(".btn-primary")
      expect(btn.attr("href")).toBe("/")
      expect(btn.text()).toContain("Return Home")
    })
  })
})
