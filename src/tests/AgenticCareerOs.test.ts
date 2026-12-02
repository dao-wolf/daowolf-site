import { describe, it, expect } from "vitest"
import * as crypto from "crypto"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"
import { BOOKING_URL } from "../data/jobTrackerPage"
import { findSiteNotes } from "./support/siteNotes"

// The Job Tracker blog post, "Building my Agentic Career OS": its words are final, so the built page is checked
// against the source text (src/tests/fixtures/job-tracker-post.md: the post's final wording, with the 27 Nov 2026
// pointer fix in the "My notes, in Obsidian" line) rather than against the .mdx that was made from it.
const POST = path.join(process.cwd(), "src/content/blog/agentic-career-os")
const dist = path.join(process.cwd(), "dist")
const page = cheerio.load(
  fs.readFileSync(path.join(dist, "blog/agentic-career-os/index.html"), "utf8")
)
const source = fs.readFileSync(
  path.join(process.cwd(), "src/tests/fixtures/job-tracker-post.md"),
  "utf8"
)

/** Only the letters and digits, in order and in their case: markup, punctuation, spacing and emoji drop out. */
const letters = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, "")

/** Every number as written, with its decimal point, colon or comma: "6.5" must not become "65". */
const numbers = (text: string) => text.match(/\d+(?:[.,:]\d+)*/g) ?? []

/** The post's text from its source: without its H1, date line and the notes for the site, and without markup. */
function sourceText(): string {
  return source
    .split("\n")
    .slice(4)
    .filter(l => !l.startsWith("*[Note for the site, not post text"))
    .filter(l => !l.startsWith("```") && !/^\|[\s|:-]+\|$/.test(l))
    .join("\n")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
}

/** The text on the built page: the article body, with a picture's alt text where the picture is, and without what
 * the site adds around the post's words (the fold-out's title and the "Open full size" hints). */
function pageText(): string {
  const body = page(".article-content").clone()
  body
    .find(
      ".fold-stage-hint, details.fold-out > summary, script, style, noscript"
    )
    .remove()
  body.find("img").each((_, img) => {
    body.find(img).replaceWith(` ${page(img).attr("alt") ?? ""} `)
  })
  const html = (body.html() ?? "").replace(/<[^>]+>/g, " ")
  return cheerio.load(`<p>${html}</p>`).text()
}

/** "same", or where the two texts first differ in their words or in their numbers. */
function verdict(want: string, got: string): string {
  const [w, g] = [letters(want), letters(got)]
  const at = [...w].findIndex((c, i) => c !== g[i])
  if (at !== -1 || w.length !== g.length) {
    const from = at === -1 ? Math.min(w.length, g.length) : at
    return `words differ at ${from}: source "${w.slice(Math.max(0, from - 40), from + 40)}" page "${g.slice(Math.max(0, from - 40), from + 40)}"`
  }
  const [wn, gn] = [numbers(want), numbers(got)]
  const n = wn.findIndex((x, i) => x !== gn[i])
  return n === -1 && wn.length === gn.length
    ? "same"
    : `numbers differ at ${n}: source ${wn[n]} page ${gn[n]}`
}

describe("The Job Tracker post (the live build)", () => {
  describe("Given its final text", () => {
    it("Then the page holds exactly the words and numbers of the source, in order, pictures' alt texts included", () => {
      expect(verdict(sourceText(), pageText())).toBe("same")
      expect(letters(sourceText()).length).toBeGreaterThan(30000)
    })

    it("Then the check can fail: a changed word, a changed case or a moved decimal point is found", () => {
      const want = sourceText()
      const got = pageText()
      for (const [from, to] of [
        ["redundancy", "redundancies"],
        ["I've been here before", "i've been here before"],
        ["6.5 hours", "65 hours"],
        ["6 hours 27 minutes", "6 hours 29 minutes"],
      ])
        expect(want).toContain(from)
      expect(verdict(want.replace("redundancy", "redundancies"), got)).toMatch(
        /^words differ/
      )
      expect(
        verdict(
          want.replace("I've been here before", "i've been here before"),
          got
        )
      ).toMatch(/^words differ/)
      expect(verdict(want.replace("6.5 hours", "65 hours"), got)).toMatch(
        /^numbers differ/
      )
    })

    it("Then no markup shows as text: no literal ** and no stray single * in what a reader sees", () => {
      const seen = page("article").clone()
      // Code samples can hold anything; the rest is prose
      seen.find("script, style, pre, code, noscript").remove()
      seen.find("img").each((_, img) => {
        seen.find(img).replaceWith(` ${page(img).attr("alt") ?? ""} `)
      })
      expect(seen.text()).not.toContain("**")
      expect(seen.text()).not.toContain("*")
    })

    it("Then none of the notes for the site builder reaches any built file", () => {
      expect(findSiteNotes(dist)).toEqual([])
      expect(page("body").text()).not.toContain("Note for the site")
    })
  })

  describe("Given its details", () => {
    it("Then it has the title, the description and both categories, and its date is not the source's date line", () => {
      expect(page("article h1").text()).toBe("Building my Agentic Career OS")
      expect(page(".standfirst-text").text()).toBe(
        "How I built my Agentic Career OS, the system of AI agents, scripts and notes behind my job search, and why the public job tracker is only the tip of the iceberg."
      )
      expect(page(".article-meta").text()).not.toContain("November 16")
      expect(page("a.post-link, .post-categories a").length).toBe(0) // a post page has no card
    })

    it("Then the section navigation has one pill for each of the seven H2s, and the labels are the agreed ones", () => {
      expect(page(".article-content h2")).toHaveLength(7)
      expect(
        page(".section-nav-pill")
          .map((_, el) =>
            page(el)
              .text()
              .replace(/^\S+\s/, "")
              .trim()
          )
          .get()
      ).toEqual([
        "Playbook",
        "Idea",
        "Risks",
        "Design",
        "Delivery",
        "Measure",
        "Wrap",
      ])
    })

    it("Then it has the fifteen headings of the source (seven H2s and eight H3s), in order", () => {
      const fromSource = source
        .split("\n")
        .filter(l => /^#{2,3} /.test(l))
        .map(l => letters(l))
      const fromPage = page(".article-content h2, .article-content h3")
        .map((_, el) => letters(page(el).text()))
        .get()
      expect(fromPage).toEqual(fromSource)
      expect(fromPage).toHaveLength(15)
    })

    it("Then its six links go where the source says, and the booking link is the site's one address", () => {
      const links = page(".article-content a")
        .map((_, el) => page(el).attr("href"))
        .get()
        .filter(href => /^https?:/.test(href!) && !/_astro/.test(href!))
      expect(links).toEqual([
        "https://daowolf.com/blog/triple-diamond-initiative-playbook/",
        "https://daowolf.com/initiative-playbook/",
        "https://daowolf.com/job-tracker/",
        "https://github.com/dao-wolf/ai-hc2",
        "https://www.linkedin.com/in/daowolf/",
        BOOKING_URL,
      ])
      expect(
        fs.readFileSync(path.join(POST, "index.mdx"), "utf8")
      ).not.toContain("calendly.com")
    })

    it("Then it has two tables and two code samples", () => {
      expect(page(".article-content table")).toHaveLength(2)
      expect(page(".article-content pre")).toHaveLength(2)
    })
  })

  describe("Given its twenty pictures", () => {
    const HASHES: Record<string, string> = {
      "fig-01.png": "f50e770d02ed",
      "fig-02.png": "251ed9aaabb3",
      "fig-03.png": "b4eed03ad2ec",
      "fig-04.png": "69cefdb693d3",
      "fig-05.png": "789f9567ac9a",
      "fig-06.png": "ed9541ec1137",
      "fig-07.png": "6ef373540458",
      "fig-08.png": "3fcf6f876272",
      "fig-09.png": "e3a75e301eba",
      "fig-10.png": "07511f4827a5",
      "fig-11.png": "c105f01d4d80",
      "fig-12.png": "a11f911b192e",
      "fig-13.png": "724a14ac879a",
      "fig-14.png": "2d35d9a9a444",
      "fig-15.png": "c7f99f053bfa",
      "fig-16.png": "864e05cc89de",
      "fig-17.png": "99bbaee0a5fc",
      "fig-18.png": "4fcadb564d13",
      "fig-19.png": "18d6d7bb0de0",
      "fig-20.png": "01c404b5410f",
    }

    it("Then each picture file is the one the post was written with (the first 12 characters of its SHA-256)", () => {
      for (const [file, hash] of Object.entries(HASHES))
        expect(
          crypto
            .createHash("sha256")
            .update(fs.readFileSync(path.join(POST, file)))
            .digest("hex")
            .slice(0, 12),
          file
        ).toBe(hash)
    })

    it("Then each alt text sits on its own picture: the picture file in the page is the one the source gives it", () => {
      const pairs = [
        ...source.matchAll(/^!\[(.*)\]\((fig-\d\d)\.png\)$/gm),
      ].map(m => ({ alt: letters(m[1]), file: m[2] }))
      expect(pairs).toHaveLength(20)
      const shown = page(".article-content img")
        .map((_, el) => ({
          alt: letters(page(el).attr("alt") ?? ""),
          src: page(el).attr("src") ?? "",
        }))
        .get()
      for (const { alt, file } of pairs) {
        const match = shown.filter(s => s.alt === alt)
        expect(match, file).toHaveLength(1)
        // The built name keeps the source file's name: /_astro/fig-03.<hash>_<hash>.webp
        expect(match[0].src, file).toContain(`/${file}.`)
      }
    })

    it("Then the page shows twenty pictures, each with the alt text of the source, word for word", () => {
      const alts = [...source.matchAll(/^!\[(.*)\]\(fig-\d\d\.png\)$/gm)].map(
        m => m[1]
      )
      expect(alts).toHaveLength(20)
      const shown = page(".article-content img")
        .map((_, el) => page(el).attr("alt"))
        .get()
      expect(shown).toHaveLength(20)
      // Compare the words: the page's typography may turn a quote or a dash into its curly form
      expect(shown.map(a => letters(a!))).toEqual(alts.map(a => letters(a)))
    })
  })

  describe("Given its two fold-outs", () => {
    it('Then "Every stage in detail" is closed and holds stages 1 to 7, each with its picture, caption and note', () => {
      const stages = page("details.fold-out")
      expect(stages).toHaveLength(1)
      expect(stages.attr("open")).toBeUndefined()
      expect(stages.children("summary").text()).toBe("Every stage in detail")
      const figures = stages.find("figure")
      expect(figures).toHaveLength(7)
      figures.each((i, el) => {
        expect(page(el).find(".fold-stage-caption").text()).toMatch(
          new RegExp(`^Stage ${i + 1}, `)
        )
        expect(page(el).find(".fold-stage-note").text().length).toBeGreaterThan(
          100
        )
        expect(page(el).find("img").attr("loading")).toBe("lazy")
      })
    })

    it("Then the explainer's paragraph is there once, closed, and its trigger is the phrase in the leak-check paragraph", () => {
      const panel = page("#why-a-script")
      expect(panel).toHaveLength(1)
      expect(panel.is("[hidden]")).toBe(true)
      expect(panel.find(".fold-out-title").text()).toBe(
        "Why a script and not the AI?"
      )
      expect(panel.text()).toContain(
        "The check has to give the same answer every time"
      )
      expect(
        page("body").text().split("Why a script and not the AI?")
      ).toHaveLength(2)
      const trigger = page('a[data-fold-trigger][href="#why-a-script"]')
      expect(trigger).toHaveLength(1)
      // The page turns a straight apostrophe into a curly one
      expect(letters(trigger.text())).toBe(
        letters("so it's ordinary code, not an AI")
      )
      expect(trigger.closest("p").text()).toContain(
        "It catches a company from any of my records"
      )
    })

    it("Then without JavaScript the explainer paragraph shows", () => {
      expect(page("noscript").html()).toMatch(
        /\.fold-out-panel\[hidden\]\s*\{\s*display:\s*block/
      )
    })
  })

  describe("Given the rest of the site", () => {
    it("Then the post has its own pages for its categories, and shows on the blog page", () => {
      for (const slug of ["ai", "career"]) {
        const list = cheerio.load(
          fs.readFileSync(
            path.join(dist, `blog/category/${slug}/index.html`),
            "utf8"
          )
        )
        expect(
          list(".post-title a")
            .map((_, el) => list(el).attr("href"))
            .get()
        ).toContain("/blog/agentic-career-os/")
      }
    })
  })
})
