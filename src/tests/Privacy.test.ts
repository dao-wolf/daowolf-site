import { describe, it, expect, beforeAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"

// The privacy notice (ADR 009) that every footer and the analytics banner link to.
describe("Privacy page (Build Verification)", () => {
  let $: cheerio.CheerioAPI
  let text: string

  beforeAll(() => {
    const html = fs.readFileSync(
      path.join(process.cwd(), "dist/privacy/index.html"),
      "utf-8"
    )
    $ = cheerio.load(html)
    text = $(".privacy").text().replace(/\s+/g, " ")
  })

  describe("Given the privacy page is rendered", () => {
    it("Then the content's heading should say what it is", () => {
      expect($("main h1").text()).toBe("Privacy")
    })

    it("Then should have the section the banner's link lands on", () => {
      expect($("#analytics").text()).toBe("Counting visits")
    })

    it("Then should name Google Analytics, its cookies and how to change your mind", () => {
      expect(text).toContain("Google Analytics")
      expect(text).toContain("_ga")
      expect(text).toContain("no more than 14 months")
      expect(text).toContain("only if you click Accept")
      expect(text).toContain('"Cookie settings"')
    })

    it("Then should link to Google's own explanation, as GA's terms ask", () => {
      expect(
        $('a[href="https://policies.google.com/technologies/partner-sites"]')
          .length
      ).toBe(1)
    })

    it("Then should state the right to object and how to complain to the ICO", () => {
      expect(text).toContain("right to object")
      expect($('a[href^="https://ico.org.uk/"]').length).toBe(1)
    })

    it("Then should say that links to GitHub, LinkedIn, Miro and Calendly lead to sites with their own privacy policies", () => {
      // Calendly: the Job Tracker page links to the booking page (BOOKING_URL)
      expect(text).toContain(
        "Links to GitHub, LinkedIn, Miro and Calendly lead to sites with their own privacy policies."
      )
    })

    it("Then should use no em-dashes or placeholders", () => {
      expect(text).not.toMatch(/—|\[[^\]]*\]/)
    })
  })
})
