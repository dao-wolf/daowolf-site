import { describe, it, expect, beforeAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"

describe("Profile Component (Build Verification)", () => {
  let $: cheerio.CheerioAPI

  beforeAll(() => {
    const html = fs.readFileSync(
      path.join(process.cwd(), "dist/index.html"),
      "utf-8"
    )
    $ = cheerio.load(html)
  })

  describe("Given the profile is rendered", () => {
    it("Then should match snapshot of Profile HTML structure", () => {
      const profileHtml = $(".profile").html()
      expect(profileHtml).toMatchSnapshot()
    })

    it("Then it should display the role", () => {
      const roleText = $(".profile-title .typing").attr("data-full-text")
      expect(roleText).toBe("Product Engineering Leader")
    })

    it("Then it should contain a profile image", () => {
      const img = $(".profile-image")
      expect(img.length).toBe(1)
      // Verify alt text for accessibility
      expect(img.attr("alt")?.trim()).toBeTruthy()
    })
  })

  describe("Given the profile picture is resized at build time", () => {
    const avatar = () => $('.profile img[alt$="profile picture"]')
    const candidates = (srcset?: string) =>
      (srcset ?? "").split(",").map(candidate => candidate.trim())

    it("Then it should be one img with alt text, shown at 150×150", () => {
      expect(avatar().length).toBe(1)
      expect(avatar().attr("width")).toBe("150")
      expect(avatar().attr("height")).toBe("150")
    })

    it("Then modern browsers should get AVIF or WebP from /_astro/ at 1x and 2x", () => {
      const sources = avatar().parent("picture").children("source")
      expect(sources.map((_, el) => $(el).attr("type")).get()).toEqual([
        "image/avif",
        "image/webp",
      ])
      sources.each((_, el) => {
        const ext = $(el).attr("type")?.replace("image/", "")
        expect(candidates($(el).attr("srcset"))).toEqual([
          expect.stringMatching(new RegExp(`^/_astro/\\S+\\.${ext}$`)),
          expect.stringMatching(new RegExp(`^/_astro/\\S+\\.${ext} 2x$`)),
        ])
      })
    })

    it("Then other browsers should get a resized JPEG from /_astro/", () => {
      expect(avatar().attr("src")).toMatch(/^\/_astro\/\S+\.jpg$/)
      expect(avatar().attr("srcset")).toMatch(/^\/_astro\/\S+\.jpg 2x$/)
    })

    it("Then every file it offers should exist and be under 50 KB", () => {
      const sources = avatar().parent("picture").children("source")
      const urls = [
        avatar().attr("src"),
        ...candidates(avatar().attr("srcset")),
        ...sources.map((_, el) => candidates($(el).attr("srcset"))).get(),
      ].map(candidate => candidate?.split(" ")[0] ?? "")
      expect(urls).toHaveLength(6)
      for (const url of urls) {
        const file = path.join(process.cwd(), "dist", url)
        expect(fs.existsSync(file), url).toBe(true)
        expect(fs.statSync(file).size, url).toBeLessThan(50 * 1024)
      }
    })
  })
})
