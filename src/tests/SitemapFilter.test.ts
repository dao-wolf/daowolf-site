import { describe, it, expect } from "vitest"
import { isListed, UNLISTED } from "../lib/sitemapFilter.mjs"

describe("Pages left out of the sitemap", () => {
  describe("Given the page filter", () => {
    it("Then it leaves out the Playbook v2 page", () => {
      expect(isListed("https://daowolf.com/initiative-playbook/v2/")).toBe(
        false
      )
    })

    it("Then it keeps the Playbook v1 page and the rest of the site", () => {
      for (const page of [
        "https://daowolf.com/",
        "https://daowolf.com/initiative-playbook/",
        "https://daowolf.com/initiative-playbook/v2",
        "https://daowolf.com/initiative-playbook/v2/extra/",
        "https://daowolf.com/blog/",
      ])
        expect(isListed(page)).toBe(true)
    })

    it("Then it leaves out one page only", () => {
      expect(UNLISTED).toHaveLength(1)
    })
  })
})
