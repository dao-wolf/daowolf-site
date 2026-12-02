import { describe, it, expect, beforeAll, afterAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"
import { buildSite, FIXTURE } from "./support/buildSite"

// The stand-in post (src/content/blog/_fixtures/) holds a block fold-out of seven stage pictures. It is only
// rendered in a test build (BLOG_TEST_FIXTURES=1), into a temporary folder.
const BUILD_MS = 240_000
const SLUG = "section-nav-stand-in"

let dir: string | undefined
let $: cheerio.CheerioAPI

beforeAll(() => {
  dir = buildSite(FIXTURE, { BLOG_TEST_FIXTURES: "1" })
  $ = cheerio.load(
    fs.readFileSync(path.join(dir, "blog", SLUG, "index.html"), "utf8")
  )
}, BUILD_MS)
afterAll(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true })
})

/** What is wrong with how a page's explainer links and panels pair up: empty when each panel has one trigger. */
function pairingProblems($page: cheerio.CheerioAPI): string[] {
  const problems: string[] = []
  const triggers = $page("[data-fold-trigger]")
    .map((_, el) => ($page(el).attr("href") ?? "").slice(1))
    .get()
  const panels = $page(".fold-out-panel")
    .map((_, el) => $page(el).attr("id") ?? "")
    .get()
  for (const id of triggers)
    if (!panels.includes(id)) problems.push(`trigger #${id} has no panel`)
  for (const id of panels) {
    const n = triggers.filter(trigger => trigger === id).length
    if (n === 0) problems.push(`panel #${id} has no trigger`)
    else if (n > 1) problems.push(`panel #${id} has ${n} triggers`)
  }
  return problems
}

describe("Fold-outs in a post", () => {
  describe("Given the explainer: a phrase inside a sentence", () => {
    const scripts = () =>
      $('script[type="module"]')
        .map((_, el) => {
          const src = $(el).attr("src")
          return src
            ? fs.readFileSync(path.join(dir!, src), "utf8")
            : $(el).html()
        })
        .get()
        .join("\n")

    it("Then the phrase is a link inside a paragraph that points at the panel, and says nothing about being open or closed yet", () => {
      const link = $("p .fold-trigger")
      expect(link).toHaveLength(1)
      expect(link.prop("tagName")).toBe("A")
      expect(link.attr("href")).toBe("#stand-in-explainer")
      // Without the script it is only a link to the paragraph, so it must not claim a state or a role
      expect(link.attr("aria-expanded")).toBeUndefined()
      expect(link.attr("role")).toBeUndefined()
      expect(link.attr("aria-controls")).toBeUndefined()
    })

    it("Then the script turns the link into a button for the panel, closed, that opens and closes it", () => {
      const js = scripts()
      expect(js).toContain("data-fold-trigger")
      expect(js).toContain("aria-expanded")
      expect(js).toContain("aria-controls")
      expect(js).toMatch(/preventDefault/)
    })

    it("Then the paragraph after it is a closed panel titled by its question, and the title names the panel", () => {
      const panel = $("#stand-in-explainer")
      expect(panel).toHaveLength(1)
      expect(panel.is("[hidden]")).toBe(true)
      expect(panel.find(".fold-out-title").text()).toBe("A stand-in question?")
      expect(panel.hasClass("fold-out")).toBe(true)
      expect(panel.attr("role")).toBe("region")
      expect(panel.attr("aria-labelledby")).toBe(
        panel.find(".fold-out-title").attr("id")
      )
      expect($("p:has(.fold-trigger)").next().attr("id")).toBe(
        "stand-in-explainer"
      )
    })

    it("Then without JavaScript the paragraph shows", () => {
      // A parser that runs scripts keeps a <noscript>'s contents as text
      expect($("noscript").html()).toMatch(
        /\.fold-out-panel\[hidden\]\s*\{\s*display:\s*block/
      )
    })

    it("Then every trigger has a panel and every panel has exactly one trigger, so a mistyped id can't hide a paragraph for good", () => {
      expect(pairingProblems($)).toEqual([])
    })

    it("Then the pairing check can fail: a trigger without a panel, a panel without a trigger, two triggers", () => {
      const page = (body: string) => cheerio.load(`<body>${body}</body>`)
      expect(
        pairingProblems(
          page(
            '<p><a data-fold-trigger href="#a">x</a></p><div class="fold-out-panel" id="b"></div>'
          )
        )
      ).toEqual(["trigger #a has no panel", "panel #b has no trigger"])
      expect(
        pairingProblems(
          page(
            '<a data-fold-trigger href="#a">x</a><a data-fold-trigger href="#a">y</a><div class="fold-out-panel" id="a"></div>'
          )
        )
      ).toEqual(["panel #a has 2 triggers"])
    })

    it("Then on paper a closed panel still prints", () => {
      const css =
        $("style").text() +
        fs
          .readdirSync(path.join(dir!, "_astro"))
          .filter(f => f.endsWith(".css"))
          .map(f => fs.readFileSync(path.join(dir!, "_astro", f), "utf8"))
          .join("\n")
      expect(css).toMatch(
        /@media\s*print\s*\{[^@]*\.fold-out-panel[^{]*\[hidden\][^{]*\{[^}]*display:\s*block/
      )
    })
  })

  describe("Given the block fold-out: Every stage in detail", () => {
    it("Then it is a closed <details> with its title as the summary", () => {
      const details = $("details.fold-out")
      expect(details).toHaveLength(1)
      expect(details.attr("open")).toBeUndefined()
      expect(details.children("summary").text()).toBe("Every stage in detail")
      expect(details.hasClass("fold-out")).toBe(true)
    })

    it("Then it holds seven stage figures, each with a picture, a caption and a note", () => {
      const figures = $("details.fold-out figure")
      expect(figures).toHaveLength(7)
      figures.each((i, el) => {
        const figure = $(el)
        expect(figure.find("img").attr("alt")).toBe(
          `Stand-in picture for stage ${i + 1}`
        )
        expect(figure.find(".fold-stage-caption").text()).toBe(
          `Stage ${i + 1}: stand-in caption`
        )
        // The caption and the note are both in the figcaption, which is the figure's last child, as HTML requires
        expect(figure.children().last().is("figcaption")).toBe(true)
        expect(figure.find("figcaption .fold-stage-caption")).toHaveLength(1)
        expect(figure.find("figcaption .fold-stage-note")).toHaveLength(1)
        expect(figure.find(".fold-stage-note").text()).toBe(
          `A short stand-in note for stage ${i + 1}.`
        )
      })
    })

    it("Then each picture is a plain link to its full-size file, with an Open full size hint inside the link", () => {
      $("details.fold-out figure").each((i, el) => {
        const link = $(el).find("a.fold-stage-link")
        expect(link).toHaveLength(1)
        // A plain link: no script hook, no new tab, no role override
        expect(link.attr("target")).toBeUndefined()
        expect(link.attr("role")).toBeUndefined()
        expect(link.attr("aria-label")).toBeUndefined()
        expect(link.find("img")).toHaveLength(1)
        expect(link.find(".fold-stage-hint").text()).toBe("Open full size")
        // Its accessible name is made of the picture's alt text and the visible hint
        expect(link.text().trim()).toBe("Open full size")
        expect(link.find("img").attr("alt")).toBe(
          `Stand-in picture for stage ${i + 1}`
        )
        // The link goes to a file in the build: the picture as it is, 1,060px wide
        const href = link.attr("href")!
        expect(href).toMatch(/^\/_astro\/stage-\d\.[\w-]+\.png$/)
        const file = path.join(dir!, href)
        expect(fs.existsSync(file)).toBe(true)
        const png = fs.readFileSync(file)
        expect(png.subarray(1, 4).toString()).toBe("PNG")
        expect(png.readUInt32BE(16)).toBe(1060)
      })
    })

    it("Then every picture in it is lazy and sized, so closed pictures are not fetched and nothing jumps", () => {
      $("details.fold-out img").each((_, el) => {
        expect($(el).attr("loading")).toBe("lazy")
        expect($(el).attr("decoding")).toBe("async")
        expect(Number($(el).attr("width"))).toBeGreaterThan(0)
        expect(Number($(el).attr("height"))).toBeGreaterThan(0)
      })
    })
  })
})

describe("Every post of the live build", () => {
  it("Then each explainer link has its panel and each panel its link, so no post can hide a paragraph for good", () => {
    const blog = path.join(process.cwd(), "dist/blog")
    const pages = fs
      .readdirSync(blog, { recursive: true, encoding: "utf8" })
      .filter(file => file.endsWith("index.html"))
    expect(pages.length).toBeGreaterThan(1)
    for (const file of pages)
      expect(
        pairingProblems(
          cheerio.load(fs.readFileSync(path.join(blog, file), "utf8"))
        ),
        file
      ).toEqual([])
  })
})
