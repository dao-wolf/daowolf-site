import { describe, it, expect, beforeAll, afterAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"
import { buildSite, FIXTURE } from "./support/buildSite"
import { countWords, readingMinutes } from "../lib/readingTime"

// The stand-in post (src/content/blog/_fixtures/) opts in to the section navigation. It is only rendered in a
// test build (BLOG_TEST_FIXTURES=1), into a temporary folder.
const BUILD_MS = 240_000
const SLUG = "section-nav-stand-in"
const SOURCE = path.join(process.cwd(), "src/content/blog/_fixtures", SLUG)
const SECTIONS = [
  "🛠️ Setting",
  "💡 First",
  "🔍 Second",
  "🧩 Third",
  "🚀 Fourth",
  "📏 Last",
]

let dir: string | undefined
let $: cheerio.CheerioAPI
let source: string

beforeAll(() => {
  dir = buildSite(FIXTURE, { BLOG_TEST_FIXTURES: "1" })
  $ = cheerio.load(
    fs.readFileSync(path.join(dir, "blog", SLUG, "index.html"), "utf8")
  )
  source = fs.readFileSync(path.join(SOURCE, "index.mdx"), "utf8")
}, BUILD_MS)
afterAll(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true })
})

/** The page's inline styles and every stylesheet the build made. */
const builtCss = () =>
  $("style").text() +
  fs
    .readdirSync(path.join(dir!, "_astro"))
    .filter(f => f.endsWith(".css"))
    .map(f => fs.readFileSync(path.join(dir!, "_astro", f), "utf8"))
    .join("\n")

const read = (file: string) =>
  cheerio.load(fs.readFileSync(path.join(dir!, file), "utf8"))

describe("Section navigation on a post that opts in", () => {
  describe("Given the stand-in post", () => {
    it("Then one sticky block sits at the top of the article, before the title", () => {
      expect($("article.article > .section-nav")).toHaveLength(1)
      const children = $("article.article").children().toArray()
      expect(children[0].attribs.class).toContain("section-nav")
      expect(children.findIndex(el => el.tagName === "header")).toBeGreaterThan(
        0
      )
    })

    it("Then it has a pill for each H2, showing the heading's emoji and its short name", () => {
      const pills = $(".section-nav-pill")
        .map((_, el) => $(el).text().trim())
        .get()
      expect(pills).toEqual(SECTIONS)
    })

    it("Then a screen reader hears each pill's name without the emoji, which is hidden from it", () => {
      const names = $(".section-nav-pill")
        .map((_, el) =>
          $(el)
            .clone()
            .find('[aria-hidden="true"]')
            .remove()
            .end()
            .text()
            .trim()
        )
        .get()
      expect(names).toEqual([
        "Setting",
        "First",
        "Second",
        "Third",
        "Fourth",
        "Last",
      ])
      expect($(".section-nav-pill [aria-hidden='true']")).toHaveLength(6)
    })

    it("Then each pill links to its H2's id, and no H3 has a pill", () => {
      const h2Ids = $(".article-content h2")
        .map((_, el) => $(el).attr("id"))
        .get()
      const hrefs = $(".section-nav-pill")
        .map((_, el) => $(el).attr("href"))
        .get()
      expect(h2Ids).toHaveLength(6)
      expect(h2Ids.every(id => id && id.length > 0)).toBe(true)
      expect(hrefs).toEqual(h2Ids.map(id => `#${id}`))
      expect($(".article-content h3").length).toBeGreaterThan(0)
    })

    it("Then the heading ids, and so the pills' links, are clean words", () => {
      const ids = $(".article-content :is(h2, h3)")
        .map((_, el) => $(el).attr("id"))
        .get()
      expect(ids).toEqual([
        "the-setting",
        "first-part-the-idea",
        "second-part-the-problem",
        "third-part-the-shape",
        "a-step-inside-the-third-part",
        "fourth-part-the-work",
        "a-step-inside-the-fourth-part",
        "last-part-the-check",
        "a-step-inside-the-last-part",
      ])
      const hrefs = $(".section-nav a")
        .map((_, el) => $(el).attr("href"))
        .get()
      for (const href of hrefs)
        expect(href).toMatch(/^#[a-z0-9]+(-[a-z0-9]+)*$/)
    })

    it("Then the only emojis on the pills are the headings' own", () => {
      const headingEmoji = $(".article-content h2")
        .map(
          (_, el) =>
            $(el)
              .text()
              .match(/^\p{Extended_Pictographic}️?/u)?.[0]
        )
        .get()
      const pillEmoji = $(".section-nav-pill")
        .map((_, el) =>
          $(el)
            .text()
            .match(/\p{Extended_Pictographic}️?/gu)
        )
        .get()
        .flat()
      expect(pillEmoji).toEqual(headingEmoji)
    })

    it("Then there is a dot for each pill: aria-hidden, out of the tab order, linking to the same section", () => {
      const dots = $(".section-nav-dot")
      expect(dots).toHaveLength(6)
      dots.each((i, el) => {
        expect($(el).attr("aria-hidden")).toBe("true")
        expect($(el).attr("tabindex")).toBe("-1")
        expect($(el).attr("href")).toBe(
          $(".section-nav-pill").eq(i).attr("href")
        )
        expect($(el).attr("title")).toBe($(".article-content h2").eq(i).text())
      })
    })

    it("Then the pills are the only focusable controls in the block", () => {
      const focusable = $(".section-nav a, .section-nav button").filter(
        (_, el) => $(el).attr("tabindex") !== "-1"
      )
      expect(focusable).toHaveLength(6)
      expect(
        focusable.filter((_, el) => $(el).hasClass("section-nav-pill"))
      ).toHaveLength(6)
    })

    it("Then the nav is labelled, and the progress rail is hidden from assistive technology", () => {
      expect($(".section-nav nav").attr("aria-label")).toBe(
        "Sections in this post"
      )
      expect($(".section-nav-rail").attr("aria-hidden")).toBe("true")
    })

    it("Then no pill is marked current and the counter starts at the first section", () => {
      expect($(".section-nav-pill[aria-current]")).toHaveLength(0)
      const minutes = readingMinutes(
        countWords(source.replace(/^---[\s\S]*?---\n/, ""))
      )
      expect($(".section-nav-count").text()).toBe(
        `1 of 6 · ${minutes} min left`
      )
      expect($(".section-nav").attr("data-minutes")).toBe(String(minutes))
    })

    it("Then a small bundled script does the highlight, fill and counter", () => {
      // Astro puts a small bundled script into the page; a larger one goes to a file under _astro/
      const modules = $('script[type="module"]')
      expect(modules.length).toBeGreaterThan(0)
      const bundled = modules
        .map((_, el) => {
          const src = $(el).attr("src")
          return src
            ? fs.readFileSync(path.join(dir!, src), "utf8")
            : $(el).html()
        })
        .get()
        .join("\n")
      expect(bundled).toContain("data-section-nav")
      expect(bundled).toContain("aria-current")
    })

    it("Then the fill and the dots reached get the styles the script switches on", () => {
      const css = builtCss()
      expect(css).toMatch(/\.section-nav-fill\[?[^{]*\{[^}]*linear-gradient/)
      expect(css).toMatch(
        /\.section-nav-dot(\[[^\]]*\])*\[data-reached\]\{[^}]*background/
      )
    })

    it("Then the page keeps clear of the sticky bar for anchors: scroll-padding-top on <html>, which has the class", () => {
      expect($("html").hasClass("has-section-nav")).toBe(true)
      const css = builtCss()
      // Where the stuck bar sits (the very top on a phone) and its height while stuck, both set by the script
      expect(css).toMatch(
        /html\.has-section-nav[^{]*\{[^}]*scroll-padding-top:\s*calc\(var\(--section-nav-top,\s*var\(--sticky-top\)\)\s*\+\s*var\(--section-nav-height,\s*7rem\)\s*\+\s*1rem\)/
      )
      // Margin and padding would add up: the headings carry no scroll-margin of their own
      expect(css).not.toMatch(/scroll-margin-top:[^;}]*--section-nav-height/)
      expect(css).toMatch(
        /\.section-nav\[?[^{]*\{(?=[^}]*position:\s*sticky)(?=[^}]*top:\s*var\(--sticky-top\))/
      )
    })

    it("Then on a short screen (zoomed in, or a phone on its side) the bar is not sticky and the page needs no padding for it", () => {
      const css = builtCss()
      expect(css).toMatch(
        /@media\s*\(max-height:\s*30rem\)\s*\{[^@]*\.section-nav\[?[^{]*\{[^}]*position:\s*static/
      )
      // The padding is only for a screen tall enough to have a sticky bar
      expect(css).toMatch(
        /@media\s*\(min-height:\s*30rem\)\s*\{[^@]*html\.has-section-nav[^{]*\{[^}]*scroll-padding-top:\s*calc/
      )
    })

    it("Then in forced colours the bar and the dots get system colours, which stay", () => {
      expect(builtCss()).toMatch(
        /@media\s*\(forced-colors:\s*active\)\s*\{[^@]*\.section-nav-rail[^{]*\{[^}]*background:\s*graytext/i
      )
    })
  })

  describe("Given a post that does not opt in", () => {
    it("Then it has no section navigation, so other posts don't change", () => {
      for (const page of [
        "blog/triple-diamond-initiative-playbook",
        "blog/to-new-beginnings",
      ]) {
        const other = read(`${page}/index.html`)
        expect(other(".section-nav")).toHaveLength(0)
        expect(other(".has-section-nav")).toHaveLength(0)
        expect(other("html").attr("class")).toBeUndefined()
      }
    })
  })
})
