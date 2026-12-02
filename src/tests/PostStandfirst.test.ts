import { describe, it, expect } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"

// A post's `description` is shown under the title in a soft panel, with the word "Summary" above it (the standfirst). Each case below
// reads the post's own frontmatter, so a reworded description doesn't break the test.
const POSTS = [
  {
    slug: "triple-diamond-initiative-playbook",
    folder: "triple-diamond-initiative-playbook",
  },
  { slug: "to-new-beginnings", folder: "New Beginnings" },
]

const descriptionOf = (folder: string) => {
  const source = fs.readFileSync(
    path.join(process.cwd(), "src/content/blog", folder, "index.md"),
    "utf8"
  )
  const line = source.match(/^description: "(.*)"$/m)
  if (!line) throw new Error(`${folder}: no description in the frontmatter`)
  return line[1]
}

describe.each(POSTS)(
  "Post standfirst: $slug (Build Verification)",
  ({ slug, folder }) => {
    const $ = cheerio.load(
      fs.readFileSync(
        path.join(process.cwd(), "dist/blog", slug, "index.html"),
        "utf8"
      )
    )

    describe("Given a reader opens the post", () => {
      it("Then the description is shown as the summary, under the title and the date", () => {
        const header = $("article header")
        expect(
          header
            .children()
            .toArray()
            .map(el => el.attribs.class ?? el.tagName)
        ).toEqual(["h1", "article-meta", "standfirst"])
        expect(header.find(".standfirst-text").text()).toBe(
          descriptionOf(folder)
        )
      })

      it("Then the panel has the word Summary once, then the description, and nothing else", () => {
        expect($(".standfirst")).toHaveLength(1)
        expect($(".standfirst").children()).toHaveLength(2)
        expect($(".standfirst-label").text()).toBe("Summary")
        // A screen reader hears the label once and then the text: no aria-label repeats it, nothing is hidden
        expect(
          $(".standfirst [aria-label], .standfirst [aria-hidden]")
        ).toHaveLength(0)
        expect($(".standfirst").text().replace(/\s+/g, " ").trim()).toBe(
          `Summary ${descriptionOf(folder)}`
        )
        expect($("body").text()).not.toMatch(/TLDR/i)
      })

      it("Then the description is marked up as the article's description, and is the page's meta description too", () => {
        expect($(".standfirst-text").attr("itemprop")).toBe("description")
        expect($('meta[name="description"]').attr("content")).toBe(
          descriptionOf(folder)
        )
      })
    })
  }
)
