import { describe, it, expect, beforeAll, afterAll } from "vitest"
import * as fs from "fs"
import * as os from "os"
import * as path from "path"
import { createRequire } from "node:module"
import {
  blogPatterns,
  TEST_FIXTURES_ENV,
  wantsFixtures,
} from "../lib/blogPatterns"
import { findSiteNotes, SITE_NOTE_MARKER } from "./support/siteNotes"

const dist = path.join(process.cwd(), "dist")

describe("Blog stand-in post (the live build)", () => {
  describe("Given a normal build", () => {
    it("Then the stand-in post is not built, listed, in the feed or in the sitemap", () => {
      expect(fs.existsSync(path.join(dist, "blog/section-nav-stand-in"))).toBe(
        false
      )
      const everything = fs
        .readdirSync(dist, { recursive: true, encoding: "utf8" })
        .filter(f => /\.(html|xml)$/.test(f))
        .map(f => fs.readFileSync(path.join(dist, f), "utf8"))
        .join("\n")
      expect(everything).not.toContain("section-nav-stand-in")
      expect(everything).not.toContain("no-summary-stand-in")
      expect(everything).not.toContain("A stand-in standfirst")
    })

    it("Then the text a post's source keeps for the site builder never reaches dist/", () => {
      expect(findSiteNotes(dist)).toEqual([])
    })
  })

  describe("Given the loader's file patterns", () => {
    it("When fixtures are not wanted, Then every _ file and folder is skipped", () => {
      expect(blogPatterns(false)).toEqual([
        "**/*.{md,mdx}",
        "!**/_*",
        "!**/_*/**",
      ])
    })

    describe("When the patterns run against real files (with tinyglobby, the glob Astro's loader uses)", () => {
      // tinyglobby is Astro's own dependency, so it is found from astro's folder
      const { glob } = createRequire(
        fs.realpathSync(
          path.join(process.cwd(), "node_modules/astro/package.json")
        )
      )("tinyglobby") as {
        glob(patterns: string[], options: { cwd: string }): Promise<string[]>
      }
      let root: string
      beforeAll(() => {
        root = fs.mkdtempSync(path.join(os.tmpdir(), "blog-patterns-"))
        for (const file of [
          "ok/index.md",
          "ok/post.mdx",
          "_draft/index.md",
          "_draft.md",
          "_fixtures/stand-in/index.mdx",
          "_fixtures/index.md",
          "_fixtures2/index.md",
          "_fixtures-wip/index.md",
          "_fixtures.md",
          "nested/_fixtures/index.md",
          "nested/_draft/index.md",
          "_other/_fixtures/index.md",
          "_fixtures/_wip/index.md",
          "_fixtures/_wip.md",
          "nested/_draft.md",
          "ok/_inner/index.md",
        ]) {
          fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
          fs.writeFileSync(path.join(root, file), "x")
        }
      })
      afterAll(() => fs.rmSync(root, { recursive: true, force: true }))

      it("Then a normal build loads only the posts that don't start with _", async () => {
        expect((await glob(blogPatterns(false), { cwd: root })).sort()).toEqual(
          ["ok/index.md", "ok/post.mdx"]
        )
      })

      it("Then a test build also loads the top-level _fixtures folder, and nothing else that starts with _", async () => {
        expect((await glob(blogPatterns(true), { cwd: root })).sort()).toEqual([
          "_fixtures/index.md",
          "_fixtures/stand-in/index.mdx",
          "ok/index.md",
          "ok/post.mdx",
        ])
      })
    })

    it("Then only the exact value 1 of the test switch asks for fixtures", () => {
      expect(TEST_FIXTURES_ENV).toBe("BLOG_TEST_FIXTURES")
      expect(wantsFixtures({ BLOG_TEST_FIXTURES: "1" })).toBe(true)
      expect(wantsFixtures({ BLOG_TEST_FIXTURES: "0" })).toBe(false)
      expect(wantsFixtures({ BLOG_TEST_FIXTURES: "true" })).toBe(false)
      expect(wantsFixtures({ BLOG_TEST_FIXTURES: "" })).toBe(false)
      expect(wantsFixtures({})).toBe(false)
    })
  })
})

describe("The site-notes guard (it must be able to fail)", () => {
  const withFiles = (files: Record<string, string>) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "notes-"))
    for (const [name, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
      fs.writeFileSync(path.join(dir, name), text)
    }
    return dir
  }

  it("Then the marker is the one the source doc's italic notes start with", () => {
    expect(SITE_NOTE_MARKER).toBe("[Note for the site, not post text")
  })

  it("When a built page holds the marker, Then it is found and named", () => {
    const dir = withFiles({
      "ok/index.html": "<p>Fine</p>",
      "blog/post/index.html": `<p><em>${SITE_NOTE_MARKER}. Fold this away.]</em></p>`,
    })
    try {
      expect(findSiteNotes(dir)).toEqual(["blog/post/index.html"])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it("When the marker is in a script, a feed or a data file, Then it is still found", () => {
    const dir = withFiles({
      "a.js": `x="${SITE_NOTE_MARKER}"`,
      "rss.xml": SITE_NOTE_MARKER,
      "data.json": `{"t":"${SITE_NOTE_MARKER}"}`,
    })
    try {
      expect(findSiteNotes(dir)).toEqual(["a.js", "data.json", "rss.xml"])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it("When the marker is cased differently or split across a tag, Then it is still found", () => {
    const dir = withFiles({
      "a.html": "<p>[NOTE FOR THE SITE, not post text.</p>",
      "b.html": "<p>[Note for the <em>site</em>, not post text.</p>",
      "c.html": "<p>[Note\nfor   the site, not post text.</p>",
    })
    try {
      expect(findSiteNotes(dir)).toEqual(["a.html", "b.html", "c.html"])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it("When a folder holds no marker, Then nothing is reported", () => {
    const dir = withFiles({
      "a.html": "<p>Note for the site, said otherwise</p>",
    })
    try {
      expect(findSiteNotes(dir)).toEqual([])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
