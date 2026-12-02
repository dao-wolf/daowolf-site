import { describe, it, expect } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"
import { countWords, readingMinutes } from "../lib/readingTime"

// The reading time beside a post's date is worked out from the post's own text when the site builds.
const POSTS = [
  {
    slug: "triple-diamond-initiative-playbook",
    folder: "triple-diamond-initiative-playbook",
    date: "October 07, 2026",
  },
  {
    slug: "to-new-beginnings",
    folder: "New Beginnings",
    date: "August 03, 2023",
  },
]

describe.each(POSTS)(
  "Reading time on a post: $slug (Build Verification)",
  ({ slug, folder, date }) => {
    const $ = cheerio.load(
      fs.readFileSync(
        path.join(process.cwd(), "dist/blog", slug, "index.html"),
        "utf8"
      )
    )
    const source = fs.readFileSync(
      path.join(process.cwd(), "src/content/blog", folder, "index.md"),
      "utf8"
    )
    const body = source.replace(/^---[\s\S]*?\n---\n/, "")

    describe("Given a reader opens the post", () => {
      it("Then the meta line shows the date and the reading time worked out from the text", () => {
        expect($(".article-meta .article-reading-time").text()).toBe(
          `${readingMinutes(countWords(body))} min read`
        )
        expect($(".article-meta").text().replace(/\s+/g, " ").trim()).toBe(
          `${date} · ${readingMinutes(countWords(body))} min read`
        )
      })

      it("Then a screen reader hears the date and the time as separate things, with no stray dot", () => {
        // The dot between them is decoration; without it a space still separates them
        const spoken = $(".article-meta")
          .clone()
          .find('[aria-hidden="true"]')
          .remove()
          .end()
          .text()
          .replace(/\s+/g, " ")
          .trim()
        expect(spoken).toBe(
          `${date} ${readingMinutes(countWords(body))} min read`
        )
      })
    })
  }
)
