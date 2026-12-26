import { describe, it, expect, beforeEach, afterEach } from "vitest"
import * as fs from "fs"
import * as os from "os"
import * as path from "path"
import {
  SITE,
  readPosts,
  readPrivacyDay,
  readQuestDay,
  readFacts,
  lastmodTable,
  lastmodSerializer,
} from "../lib/sitemapDates.mjs"

// The dates the sitemap gives each page, and where each one comes from. A page the code can't date gets none.

// The frontmatter of a post: its slug, a list of categories and a date, each one overridable.
const front = (slug: string, categories = "[ai]", date = "2026-01-02") =>
  `date: ${date}\nslug: ${slug}\ncategories: ${categories}`

describe("Sitemap dates", () => {
  let root: string
  const write = (file: string, text: string) => {
    const full = path.join(root, file)
    fs.mkdirSync(path.dirname(full), { recursive: true })
    fs.writeFileSync(full, text)
  }
  const addPost = (file: string, frontmatter: string) =>
    write(file, `---\ntitle: "T"\n${frontmatter}\n---\n\nBody\n`)
  const slugs = () =>
    readPosts(root)
      .map(p => p.slug)
      .sort()
  const dist = () => path.join(root, "dist")
  const writeBuilt = (built: unknown) =>
    write("dist/chapters.json", JSON.stringify({ built }))

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "sitemap-dates-"))
  })
  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true })
  })

  describe("Given the blog posts", () => {
    it("Then each post's slug, categories and day come from its frontmatter", () => {
      addPost(
        "one/index.md",
        'date: "2023-08-03T10:00:00.000Z"\nslug: "first-post"\ncategories: ["career"]'
      )
      addPost(
        "two/index.mdx",
        'date: "2026-11-18T12:00:00.000Z"\nslug: "second-post"\ncategories: ["ai", "career"]'
      )
      const posts = readPosts(root).sort((a, b) => a.day.localeCompare(b.day))
      expect(posts).toEqual([
        { slug: "first-post", categories: ["career"], day: "2023-08-03" },
        {
          slug: "second-post",
          categories: ["ai", "career"],
          day: "2026-11-18",
        },
      ])
    })

    it("Then the day of an update wins over the day of publishing", () => {
      addPost(
        "p/index.md",
        `${front("p")}\nupdatedDate: "2026-12-01T09:00:00.000Z"`
      )
      expect(readPosts(root)[0].day).toBe("2026-12-01")
    })

    it("Then a date without quotes, or in single quotes, is read too", () => {
      addPost("a/index.md", front("a"))
      addPost("b/index.md", front("'b'", "['ai']", "'2026-03-04'"))
      const found = readPosts(root).map(p => `${p.slug}:${p.day}`)
      expect(found.sort()).toEqual(["a:2026-01-02", "b:2026-03-04"])
    })

    it("Then a post with no slug is read with no slug", () => {
      addPost("p/index.md", "date: 2026-01-02\ncategories: [ai]")
      expect(readPosts(root)).toEqual([
        { slug: undefined, categories: ["ai"], day: "2026-01-02" },
      ])
    })

    it("Then a draft, a folder or a file starting with _ is left out", () => {
      addPost("_draft/index.md", front("draft"))
      addPost("p/_notes.md", front("notes"))
      addPost("ok/index.md", front("ok"))
      expect(slugs()).toEqual(["ok"])
    })

    it("Then only Markdown files count as posts", () => {
      addPost("a/index.md.bak", front("a"))
      addPost("b/index.mdx.old", front("b"))
      addPost("c/index.mdx", front("c"))
      expect(slugs()).toEqual(["c"])
    })

    it("Then quotes come off a value only when they wrap all of it", () => {
      addPost("a/index.md", front('a"b"'))
      addPost("b/index.md", front('"a"b'))
      addPost("c/index.md", front("  'c'  "))
      expect(slugs()).toEqual(['"a"b', 'a"b"', "c"])
    })
  })

  describe("Given the categories of a post", () => {
    const categoriesOf = (frontmatter: string) => {
      addPost("p/index.md", frontmatter)
      return readPosts(root)[0].categories
    }

    it("Then a list on separate lines is read too", () => {
      const lines = "categories:\n  - ai\n  - career"
      expect(categoriesOf(`date: 2026-01-02\nslug: p\n${lines}`)).toEqual([
        "ai",
        "career",
      ])
    })

    it("Then a list on separate lines stops at the next key and keeps a dash inside an item", () => {
      const lines = "categories:\n  - ai -x\n  - career\ndate: 2026-01-02"
      expect(categoriesOf(`${lines}\nslug: p`)).toEqual(["ai -x", "career"])
    })

    it("Then a list on one line drops only its outer brackets and any empty item", () => {
      expect(categoriesOf(front("p", "[ai, ]"))).toEqual(["ai"])
      expect(categoriesOf(front("p", "[x[y, z]w]"))).toEqual(["x[y", "z]w"])
    })

    it("Then one bare word is one category, and none at all is none", () => {
      expect(categoriesOf(front("p", "solo"))).toEqual(["solo"])
      expect(categoriesOf(front("p", ""))).toEqual([])
    })
  })

  describe("Given a post the build can't read", () => {
    const fails = (match: RegExp) =>
      expect(() => readPosts(root)).toThrow(match)

    it("Then a post with no date stops the build and names its file", () => {
      addPost("bad/index.md", "slug: bad\ncategories: [ai]")
      fails(/bad[\\/]index\.md: date: no readable date/)
    })

    it("Then a day that does not exist stops the build and names its file", () => {
      for (const date of ["2026-02-31", "2026-13-01", "2026-1-2", "soon"]) {
        addPost("bad/index.md", front("bad", "[ai]", date))
        fails(new RegExp(`index\\.md: date: no readable date, got "${date}"`))
      }
    })

    it("Then a post with no frontmatter at its start stops the build and names its file", () => {
      write("bad/index.md", "Just text.\n")
      fails(/bad[\\/]index\.md: no frontmatter/)
      write("bad/index.md", `\n---\n${front("late")}\n---\n`)
      fails(/bad[\\/]index\.md: no frontmatter/)
    })
  })

  describe("Given the privacy page", () => {
    it("Then its day is the day its text says it was last updated", () => {
      expect(
        readPrivacyDay('<p class="x">Last updated 28 October 2026</p>')
      ).toBe("2026-10-28")
      expect(readPrivacyDay("Last updated 5 March 2027")).toBe("2027-03-05")
    })

    it("Then a page that says no such thing stops the build", () => {
      expect(() => readPrivacyDay("Nothing here")).toThrow(/Last updated/)
      expect(() => readPrivacyDay("Last updated 5 Marchember 2027")).toThrow(
        /month/
      )
    })

    it("Then a day that does not exist stops the build and names the page", () => {
      expect(() => readPrivacyDay("Last updated 31 February 2026")).toThrow(
        'the privacy page: no readable date, got "2026-02-31"'
      )
    })
  })

  describe("Given a tool's package", () => {
    it("Then its day is the build day its chapters file records", () => {
      writeBuilt("2026-11-01")
      expect(readQuestDay(dist())).toBe("2026-11-01")
    })

    it("Then a missing or malformed build day stops the build", () => {
      for (const built of [
        undefined,
        "Nov 2026",
        "x2026-11-01",
        "2026-11-01x",
      ]) {
        writeBuilt(built)
        expect(() => readQuestDay(dist())).toThrow(/built/)
      }
    })
  })

  describe("Given a repository's folders", () => {
    it("Then the facts come from its blog, its privacy page and the Quest package", () => {
      addPost("src/content/blog/p/index.md", front("p"))
      write("src/pages/privacy.astro", "<p>Last updated 3 April 2026</p>")
      writeBuilt("2026-05-06")
      expect(readFacts(root, dist())).toEqual({
        posts: [{ slug: "p", categories: ["ai"], day: "2026-01-02" }],
        privacy: "2026-04-03",
        quest: "2026-05-06",
      })
    })

    it("Then this site's own facts are all readable, and the Quest default is its installed package", () => {
      const facts = readFacts(process.cwd())
      const days = [facts.privacy, facts.quest, ...facts.posts.map(p => p.day)]
      expect(facts.posts.length).toBeGreaterThanOrEqual(3)
      for (const day of days) expect(day).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    })
  })

  describe("Given what is known about the pages", () => {
    const facts = {
      posts: [
        { slug: "mid", categories: ["discovery-delivery"], day: "2026-10-07" },
        { slug: "new", categories: ["ai", "career"], day: "2026-11-18" },
        { slug: "old", categories: ["career"], day: "2023-08-03" },
      ],
      privacy: "2026-10-28",
      quest: "2026-11-01",
    }
    const table = lastmodTable(facts)
    const dayOf = (route: string) => table.get(`${SITE}${route}`)

    it("Then the pages are on daowolf.com", () => {
      expect(SITE).toBe("https://daowolf.com")
      expect(table.get("https://daowolf.com/privacy/")).toBe("2026-10-28")
    })

    it("Then each post has its own day", () => {
      expect(dayOf("/blog/old/")).toBe("2023-08-03")
      expect(dayOf("/blog/mid/")).toBe("2026-10-07")
      expect(dayOf("/blog/new/")).toBe("2026-11-18")
    })

    it("Then the blog has the newest post's day", () => {
      expect(dayOf("/blog/")).toBe("2026-11-18")
    })

    it("Then a category has the newest day among its own posts", () => {
      expect(dayOf("/blog/category/career/")).toBe("2026-11-18")
      expect(dayOf("/blog/category/discovery-delivery/")).toBe("2026-10-07")
    })

    it("Then the privacy page and the Quest page have the days they name", () => {
      expect(dayOf("/privacy/")).toBe("2026-10-28")
      expect(dayOf("/projects/system-design-quest/")).toBe("2026-11-01")
    })

    it("Then no other page has a day", () => {
      expect([...table.keys()].sort()).toEqual(
        [
          "/blog/",
          "/blog/category/ai/",
          "/blog/category/career/",
          "/blog/category/discovery-delivery/",
          "/blog/mid/",
          "/blog/new/",
          "/blog/old/",
          "/privacy/",
          "/projects/system-design-quest/",
        ].map(route => `${SITE}${route}`)
      )
    })

    it("Then a post with no slug counts for the blog and its category, and has no page of its own", () => {
      const noSlug = { slug: undefined, categories: ["ai"], day: "2026-12-01" }
      const withIt = lastmodTable({ ...facts, posts: [...facts.posts, noSlug] })
      expect(withIt.get(`${SITE}/blog/`)).toBe("2026-12-01")
      expect(withIt.get(`${SITE}/blog/category/ai/`)).toBe("2026-12-01")
      expect(withIt.size).toBe(table.size)
    })

    it("Then a blog with no posts has no day", () => {
      const none = lastmodTable({ ...facts, posts: [] })
      expect(none.has(`${SITE}/blog/`)).toBe(false)
      expect(none.get(`${SITE}/privacy/`)).toBe("2026-10-28")
    })
  })

  describe("Given the sitemap's way of writing each entry", () => {
    const serialize = lastmodSerializer(
      new Map([[`${SITE}/privacy/`, "2026-10-28"]])
    )

    it("Then a page with a day gets it as its date, and keeps its other fields", () => {
      expect(
        serialize({ url: `${SITE}/privacy/`, changefreq: "weekly" })
      ).toEqual({
        url: `${SITE}/privacy/`,
        changefreq: "weekly",
        lastmod: "2026-10-28",
      })
    })

    it("Then a page with no day is left as it is, with no date at all", () => {
      const written = serialize({ url: `${SITE}/services/` })
      expect(written).toEqual({ url: `${SITE}/services/` })
      expect(Object.keys(written)).not.toContain("lastmod")
    })
  })
})
