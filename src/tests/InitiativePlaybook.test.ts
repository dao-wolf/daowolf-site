import { describe, it, expect, beforeAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"

describe("Initiative Playbook Page (Build Verification)", () => {
  let $: cheerio.CheerioAPI
  const dist = (file: string) => path.join(process.cwd(), "dist", file)

  beforeAll(() => {
    try {
      $ = cheerio.load(
        fs.readFileSync(dist("initiative-playbook/index.html"), "utf-8")
      )
    } catch (e) {
      $ = cheerio.load("")
    }
  })

  describe("Given a visitor opens the playbook page", () => {
    it("Then it should show the title and say it is a v1 demo", () => {
      expect($("h1").text()).toContain("Triple Diamond Initiative Playbook")
      expect($(".eyebrow").text()).toContain("A demo of a tool I'm building")
      expect($(".badge").text()).toBe("v1")
    })

    it("Then it should link to the Miro template and to LinkedIn for feedback", () => {
      const links = $("a")
        .map((_, a) => $(a).attr("href"))
        .get()
      expect(links).toContain(
        "https://miro.com/templates/triple-diamond-initiative-playbook/"
      )
      expect($("a.btn").text()).toContain("Share feedback on the playbook")
      expect(links).toContain("https://linkedin.com/in/daowolf")
    })

    it("Then it should embed the interactive playbook behind its enabled flag", () => {
      const playbook = $("triple-diamond-playbook")
      expect(playbook.length).toBe(1)
      expect(playbook.attr("enabled")).toBeDefined()
      expect(playbook.attr("pack-src")).toBe("/initiative-playbook/pack.json")
      expect(
        $('script[src="/initiative-playbook/triple-diamond.js"]').length
      ).toBe(1)
    })

    it("Then the playbook's files should be published alongside the page", () => {
      for (const file of [
        "triple-diamond.js",
        "core.js",
        "pack.json",
        "sample-initiative.json",
        "og.png",
      ]) {
        expect(fs.existsSync(dist(`initiative-playbook/${file}`))).toBe(true)
      }
    })
  })

  describe("Given the flashcard decks", () => {
    it("Then it should show the session steps, other uses and tips as decks", () => {
      const decks = $("[data-deck]")
      expect(decks.map((_, d) => $(d).attr("aria-label")).get()).toEqual([
        "How to run a session",
        "Other ways to use it",
        "Tips",
      ])
    })

    it("Then each deck should have its cards and previous/next controls", () => {
      const counts = $("[data-deck]")
        .map((_, d) => $(d).find(".card").length)
        .get()
      expect(counts).toEqual([10, 8, 4])
      expect($("[data-deck] [data-prev]").length).toBe(3)
      expect($("[data-deck] [data-next]").length).toBe(3)
    })
  })

  describe("Given the page is shared as a link", () => {
    it("Then it should have a preview image and a description", () => {
      expect($('meta[property="og:image"]').attr("content")).toBe(
        "https://daowolf.com/initiative-playbook/og.png"
      )
      expect(
        $('meta[name="description"]').attr("content")?.length
      ).toBeGreaterThan(20)
    })
  })

  describe("Given the playbook's first address was retired on 14 Oct", () => {
    it("Then /triple-diamond should no longer be served", () => {
      expect(fs.existsSync(dist("triple-diamond"))).toBe(false)
    })

    it("Then the launch post should link to the new address", () => {
      const post = fs.readFileSync(
        dist("blog/triple-diamond-initiative-playbook/index.html"),
        "utf-8"
      )
      expect(post).toContain("https://daowolf.com/initiative-playbook")
      expect(post).not.toContain('href="https://daowolf.com/triple-diamond"')
    })
  })

  describe("Given the main navigation", () => {
    it("Then the Playbook link should be marked as the current page", () => {
      const link = $('nav a[href="/initiative-playbook"]')
      expect(link.text()).toContain("Playbook")
      expect(link.attr("aria-current")).toBe("page")
    })
  })
})
