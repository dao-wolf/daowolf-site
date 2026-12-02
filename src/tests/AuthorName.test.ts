import { describe, it, expect, beforeAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"

/**
 * Acceptance: the author is identified as "Oleg Desantis" wherever identity
 * matters — visible headings, accessible image text, search/social metadata,
 * and the RSS feed.
 *
 * The name is a literal on purpose. This test is the spec; importing the
 * constant from src/consts.ts would make it agree with the code by definition.
 */
const AUTHOR = "Oleg Desantis"

const distDir = path.join(process.cwd(), "dist")
const loadHtml = (file: string) =>
  cheerio.load(fs.readFileSync(path.join(distDir, file), "utf-8"))

describe("Author Identity (Build Verification)", () => {
  let home: cheerio.CheerioAPI
  let services: cheerio.CheerioAPI
  let rss: cheerio.CheerioAPI

  beforeAll(() => {
    home = loadHtml("index.html")
    services = loadHtml("services/index.html")
    rss = cheerio.load(
      fs.readFileSync(path.join(distDir, "rss.xml"), "utf-8"),
      {
        xml: true,
      }
    )
  })

  describe("Given a visitor lands on the homepage", () => {
    it("Then the sidebar profile names the author", () => {
      expect(home(".profile-name").text().trim()).toBe(AUTHOR)
    })

    it("Then the hero introduces the author by name", () => {
      expect(home(".hero-title-highlight").text().trim()).toBe(AUTHOR)
    })

    it("Then the profile image is described by name for screen readers", () => {
      expect(home(".profile-image").attr("alt")).toBe(
        `${AUTHOR}' profile picture`
      )
    })

    it("Then the search description names the author", () => {
      expect(home('meta[name="description"]').attr("content")).toContain(AUTHOR)
    })
  })

  describe("Given a search engine indexes the services page", () => {
    it("Then the search description names the author", () => {
      expect(services('meta[name="description"]').attr("content")).toContain(
        AUTHOR
      )
    })
  })

  describe("Given a reader subscribes to the RSS feed", () => {
    it("Then the feed attributes the site to the author", () => {
      expect(rss("channel > description").first().text()).toContain(AUTHOR)
    })
  })
})
