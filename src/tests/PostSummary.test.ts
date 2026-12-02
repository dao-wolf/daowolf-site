import { describe, it, expect, beforeAll, afterAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"
import { buildSite, FIXTURE } from "./support/buildSite"

// The summary panel shows a post's description. A post with no description gets no panel (and no empty label).
// Both stand-ins are only rendered in a test build (BLOG_TEST_FIXTURES=1), into a temporary folder.
const BUILD_MS = 240_000
let dir: string | undefined
const read = (slug: string) =>
  cheerio.load(
    fs.readFileSync(path.join(dir!, "blog", slug, "index.html"), "utf8")
  )

beforeAll(() => {
  dir = buildSite(FIXTURE, { BLOG_TEST_FIXTURES: "1" })
}, BUILD_MS)
afterAll(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true })
})

describe("The summary panel (test build with the stand-in posts)", () => {
  it("Given a post with a description, Then it has the panel with the label and the description", () => {
    const $ = read("section-nav-stand-in")
    expect($(".standfirst .standfirst-label").text()).toBe("Summary")
    expect($(".standfirst .standfirst-text").text()).toBe(
      "A stand-in standfirst of two short sentences. The real description arrives with the post."
    )
  })

  it("Given a post with no description, Then there is no panel, no label and no description markup", () => {
    const $ = read("no-summary-stand-in")
    expect($("article h1").text()).toBe("A stand-in post with no description")
    expect(
      $(".standfirst, .standfirst-label, [itemprop='description']")
    ).toHaveLength(0)
    expect($("body").text()).not.toContain("Summary")
  })
})
