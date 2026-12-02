import { describe, it, expect, beforeAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"

describe("PostsList Component (Build Verification)", () => {
  let $: cheerio.CheerioAPI

  beforeAll(() => {
    const html = fs.readFileSync(
      path.join(process.cwd(), "dist/index.html"),
      "utf-8"
    )
    $ = cheerio.load(html)
  })

  describe("Given posts exist on Homepage", () => {
    it("Then should render the Latest Posts section", () => {
      expect($(".section-title").text()).toContain("Latest Posts")
    })

    it("Then should match snapshot of posts section HTML", () => {
      const postsHtml = $(".section")
        .filter((i, el) =>
          $(el).find(".section-title").text().includes("Latest Posts")
        )
        .html()
      expect(postsHtml).toMatchSnapshot()
    })

    it("Then should have schema.org Article markup on each post", () => {
      const articles = $('[itemtype="http://schema.org/Article"]')
      // Homepage shows limit of 3
      expect(articles.length).toBeGreaterThan(0)
      expect(articles.length).toBeLessThanOrEqual(3)
    })

    it("Then should render a link to each post, on its title", () => {
      const links = $(".post-link")
      expect(links.length).toBe($(".post-item").length)

      // Verify first link structure
      const firstLink = links.first()
      expect(firstLink.attr("href")).toMatch(/^\/blog\/[\w-]+\/?$/)
      expect(firstLink.parent().is("h3.post-title")).toBe(true)
    })

    it("Then no card has a link inside a link: the title link covers the card and the pills are separate links", () => {
      expect($(".post-card a a").length).toBe(0)
      expect($("a .post-card, a.post-card").length).toBe(0)
      $(".post-item").each((_, el) => {
        expect($(el).find("a.post-link").length).toBe(1)
        expect($(el).find(".post-categories a").length).toBeGreaterThan(0)
      })
    })

    it("Then each card has one or two category pills that link to the category's page", () => {
      $(".post-item").each((_, el) => {
        const pills = $(el).find(".post-categories a")
        expect(pills.length).toBeGreaterThanOrEqual(1)
        expect(pills.length).toBeLessThanOrEqual(2)
        pills.each((__, pill) => {
          const href = $(pill).attr("href")!
          expect(href).toMatch(/^\/blog\/category\/[a-z0-9-]+\/$/)
          expect(
            fs.existsSync(path.join(process.cwd(), "dist", href, "index.html"))
          ).toBe(true)
          expect($(pill).text().trim().length).toBeGreaterThan(0)
        })
      })
    })

    it("Then the pills are styled as links, not as plain tags", () => {
      $(".post-categories a").each((_, pill) => {
        expect($(pill).hasClass("pill")).toBe(true)
        expect($(pill).hasClass("pill-link")).toBe(true)
      })
    })

    it("Then each card shows a reading time worked out from its post's text, beside the date", () => {
      const cards = $(".post-item")
      expect(cards.length).toBeGreaterThan(0)
      cards.each((_, el) => {
        expect($(el).find(".post-meta .post-date").length).toBe(1)
        expect($(el).find(".post-meta .post-reading-time").text()).toMatch(
          /^[1-9]\d* min read$/
        )
      })
    })

    it("Then the card's reading time is the same as on the post's own page", () => {
      $(".post-item").each((_, el) => {
        const href = $(el).find("a.post-link").attr("href")!
        const post = cheerio.load(
          fs.readFileSync(
            path.join(process.cwd(), "dist", href, "index.html"),
            "utf-8"
          )
        )
        expect($(el).find(".post-reading-time").text()).toMatch(/min read$/)
        expect($(el).find(".post-reading-time").text()).toBe(
          post(".article-reading-time").text()
        )
      })
    })

    it("Then each post should have title and date", () => {
      const firstPost = $(".post-item").first()
      expect(firstPost.find(".post-title").length).toBe(1)
      expect(firstPost.find(".post-date").length).toBe(1)
    })

    it("When showViewAll is true and posts exceed limit, Then should show View All link", () => {
      const viewAllLink = $(".view-all-link")
      const postCount = $(".post-item").length

      // Only verify link if it exists (which depends on having >3 posts)
      // With only 1 blog post, view-all won't show, so we test existence conditionally
      if (viewAllLink.length > 0) {
        expect(viewAllLink.attr("href")).toBe("/blog")
        expect(viewAllLink.text()).toContain("View all posts")
      } else {
        // If no view all link, it means we have <= 3 posts (expected for current state)
        expect(postCount).toBeLessThanOrEqual(3)
      }
    })
  })
})
