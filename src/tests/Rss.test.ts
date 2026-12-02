import { describe, it, expect, beforeAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"

describe("RSS Feed (Build Verification)", () => {
  let $: cheerio.CheerioAPI

  beforeAll(() => {
    const xml = fs.readFileSync(
      path.join(process.cwd(), "dist/rss.xml"),
      "utf-8"
    )
    $ = cheerio.load(xml, { xml: true })
  })

  describe("Given the feed is built", () => {
    it("Then every item should have a title, link and date", () => {
      const items = $("item")
      expect(items.length).toBeGreaterThan(0)
      items.each((_, item) => {
        expect($(item).find("title").text()).toBeTruthy()
        expect($(item).find("link").text()).toMatch(
          /^https:\/\/daowolf\.com\/blog\//
        )
        expect(Date.parse($(item).find("pubDate").text())).not.toBeNaN()
      })
    })

    // getCollection() doesn't guarantee an order, so the feed must sort.
    it("Then the newest post should come first", () => {
      const dates = $("item > pubDate")
        .map((_, el) => Date.parse($(el).text()))
        .get()
      expect(dates).toEqual([...dates].sort((a, b) => b - a))
    })
  })
})
