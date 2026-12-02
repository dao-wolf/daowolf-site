import { describe, it, expect, beforeAll, afterAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"
import categories from "../data/categories.json"
import { buildSite, FIXTURE } from "./support/buildSite"

const BUILD_MS = 240_000
const dist = path.join(process.cwd(), "dist")
const load = (root: string, file: string) =>
  cheerio.load(fs.readFileSync(path.join(root, file), "utf8"))

/** The post and category links on a built blog page's cards, as pairs of post and category slug. */
function pillLinks($: cheerio.CheerioAPI) {
  // The newest post is the big card for 14 days after its date, not a .post-item: take its pills too, so what
  // these tests find never depends on today's date
  const featured = $(".featured-card")
    .map((_, card) => {
      const post = $(card).find("h2 a").attr("href")!
      return $(card)
        .find(".featured-categories a")
        .map((__, pill) => ({
          post,
          href: $(pill).attr("href")!,
          label: $(pill).text().trim(),
        }))
        .get()
    })
    .get()
  const listed = $(".post-item")
    .map((_, card) => {
      const post = $(card).find("a.post-link").attr("href")!
      return $(card)
        .find(".post-categories a")
        .map((__, pill) => ({
          post,
          href: $(pill).attr("href")!,
          label: $(pill).text().trim(),
        }))
        .get()
    })
    .get()
  return [...featured, ...listed]
}

describe("Category pages (the live build)", () => {
  const $blog = load(dist, "blog/index.html")
  const cards = $blog(".post-item")

  it("Then every card has one or two category pills", () => {
    expect(cards.length).toBeGreaterThan(0)
    cards.each((_, card) => {
      const n = $blog(card).find(".post-categories a").length
      expect(n).toBeGreaterThanOrEqual(1)
      expect(n).toBeLessThanOrEqual(2)
    })
  })

  it("Then every category a post uses has a page, and each page lists at least one post", () => {
    const used = new Set(pillLinks($blog).map(link => link.href))
    expect(used.size).toBeGreaterThan(0)
    for (const href of used) {
      const file = path.join(href, "index.html")
      expect(fs.existsSync(path.join(dist, file)), `${href} exists`).toBe(true)
      expect(load(dist, file)(".post-item").length).toBeGreaterThanOrEqual(1)
    }
  })

  it("Then a pill's page lists the post that the pill is on, and is titled with the category", () => {
    for (const { post, href, label } of pillLinks($blog)) {
      const page = load(dist, path.join(href, "index.html"))
      const links = page("a.post-link")
        .map((_, el) => page(el).attr("href"))
        .get()
      expect(links).toContain(post)
      expect(page("main h1").text()).toBe(label)
      expect(page("title").text()).toBe(`${label} | Blog | DAO Wolf Den`)
    }
  })

  it("Then a category page has a way back to all posts, and its posts newest first", () => {
    for (const href of new Set(pillLinks($blog).map(link => link.href))) {
      const page = load(dist, path.join(href, "index.html"))
      expect(page('.category-back a[href="/blog/"]').length).toBe(1)
      const dates = page(".post-date")
        .map((_, el) => Date.parse(page(el).text()))
        .get()
      expect([...dates].sort((a, b) => b - a)).toEqual(dates)
    }
  })

  it("Then no category page exists for a category that no post uses", () => {
    const pages = fs.existsSync(path.join(dist, "blog/category"))
      ? fs.readdirSync(path.join(dist, "blog/category"))
      : []
    const used = new Set(
      pillLinks($blog).map(link => link.href.split("/").filter(Boolean).at(-1))
    )
    expect(pages.sort()).toEqual([...used].sort())
  })

  it("Then the category pages are in the sitemap", () => {
    const sitemap = fs
      .readdirSync(dist)
      .filter(f => f.startsWith("sitemap-") && f.endsWith(".xml"))
      .map(f => fs.readFileSync(path.join(dist, f), "utf8"))
      .join("\n")
    for (const href of new Set(pillLinks($blog).map(link => link.href)))
      expect(sitemap).toContain(`https://daowolf.com${href}`)
  })
})

describe("Category pages (with the stand-in post, which uses AI and Career)", () => {
  const MODULES = path.join(process.cwd(), ".astro/content-modules.mjs")
  let dir: string | undefined
  let modulesBefore: string
  beforeAll(() => {
    modulesBefore = fs.readFileSync(MODULES, "utf8")
    dir = buildSite(FIXTURE, { BLOG_TEST_FIXTURES: "1" })
  }, BUILD_MS)
  afterAll(() => {
    if (dir) fs.rmSync(dir, { recursive: true, force: true })
  })

  const titles = (slug: string) => {
    const page = load(dir!, `blog/category/${slug}/index.html`)
    return page(".post-title a")
      .map((_, el) => page(el).text())
      .get()
  }

  it("Then the build left .astro/content-modules.mjs, which git tracks, as it found it", () => {
    expect(fs.readFileSync(MODULES, "utf8")).toBe(modulesBefore)
    expect(modulesBefore).not.toContain("section-nav-stand-in")
  })

  it("Then every category on the list has a page that lists at least one post", () => {
    for (const { slug, label } of categories) {
      const file = `blog/category/${slug}/index.html`
      expect(fs.existsSync(path.join(dir!, file)), `${slug} page`).toBe(true)
      const page = load(dir!, file)
      expect(page("main h1").text()).toBe(label)
      expect(
        page(".post-item").length,
        `${slug} lists a post`
      ).toBeGreaterThanOrEqual(1)
    }
  })

  it("Then the AI and Career pages list the stand-in post, and the Career page puts it before the 2023 post", () => {
    const standIn = "A stand-in post for the blog tests"
    expect(titles("ai")).toContain(standIn)
    const career = titles("career")
    expect(career).toContain(standIn)
    expect(career).toContain("To New Beginnings")
    expect(career.indexOf(standIn)).toBeLessThan(
      career.indexOf("To New Beginnings")
    )
    expect(titles("discovery-delivery")).not.toContain(standIn)
  })

  it("Then the stand-in post itself is built, dated 1 June 2099, with six sections", () => {
    const post = load(dir!, "blog/section-nav-stand-in/index.html")
    expect(post("article h1").text()).toBe("A stand-in post for the blog tests")
    expect(post(".article-meta").text()).toContain("June 01, 2099")
    expect(post(".article-content h2")).toHaveLength(6)
  })

  it("Then the category page keeps the section heading for its posts", () => {
    const page = load(dir!, "blog/category/career/index.html")
    expect(page("h2.section-title").text()).toBe("Posts in Career")
  })
})
