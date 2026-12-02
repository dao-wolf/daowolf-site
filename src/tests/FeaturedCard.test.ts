import { describe, it, expect, afterAll, beforeAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"
import { buildSite, FIXTURE } from "./support/buildSite"

// The blog page's big card for the newest post, for 14 days after its date. The stand-in post is dated far ahead
// (2099-06-01T12:00:00Z), so it is always the newest, whatever real posts there are. It is built "at" a chosen date
// with BLOG_TEST_NOW, so each state of the rule is checked in a real build and no test depends on today's date.
const BUILD_MS = 240_000
const STAND_IN_DATE = Date.parse("2099-06-01T12:00:00.000Z")
const at = (ms: number) => new Date(STAND_IN_DATE + ms).toISOString()
const DAY = 24 * 60 * 60 * 1000
const TITLE = "A stand-in post for the blog tests"
const OLDER = [
  "A faster pipeline just ships a bad idea faster",
  "To New Beginnings",
]

const built: string[] = []
afterAll(() =>
  built.forEach(dir => fs.rmSync(dir, { recursive: true, force: true }))
)

function blogPageBuiltAt(now: string) {
  const dir = buildSite(FIXTURE, {
    BLOG_TEST_FIXTURES: "1",
    BLOG_TEST_NOW: now,
  })
  built.push(dir)
  const page = (file: string) =>
    cheerio.load(fs.readFileSync(path.join(dir, file), "utf8"))
  return {
    blog: page("blog/index.html"),
    home: page("index.html"),
    page,
    dir,
  }
}

const listed = ($: cheerio.CheerioAPI) =>
  $(".post-item .post-title a")
    .map((_, el) => $(el).text())
    .get()

describe("The big card, inside the 14 days", () => {
  let blog: cheerio.CheerioAPI
  let home: cheerio.CheerioAPI
  let dir: string
  beforeAll(() => {
    ;({ blog, home, dir } = blogPageBuiltAt(at(3 * DAY)))
  }, BUILD_MS)

  it(
    "Then the newest post has one big card, above the list",
    () => {
      expect(blog(".featured .featured-card")).toHaveLength(1)
      const order = blog("main")
        .find(".featured, .posts-list")
        .toArray()
        .map(el => el.attribs.class)
      expect(order[0]).toContain("featured")
    },
    BUILD_MS
  )

  it("Then it shows a New badge, the date, the reading time, the title as a link, the description, the pills and a Read the post button", () => {
    const card = blog(".featured-card")
    expect(card.find(".featured-badge").text()).toBe("New")
    expect(card.find(".featured-date").text()).toBe("June 01, 2099")
    expect(card.find(".featured-reading-time").text()).toMatch(/^\d+ min read$/)
    const title = card.find("h2.featured-title a")
    expect(title.text()).toBe("A stand-in post for the blog tests")
    expect(title.attr("href")).toBe("/blog/section-nav-stand-in/")
    expect(card.find(".featured-description").text()).toContain(
      "A stand-in standfirst"
    )
    const pills = card.find(".featured-categories a")
    expect(pills.map((_, el) => blog(el).text()).get()).toEqual([
      "AI",
      "Career",
    ])
    expect(pills.map((_, el) => blog(el).attr("href")).get()).toEqual([
      "/blog/category/ai/",
      "/blog/category/career/",
    ])
    const read = card.find("a.featured-read")
    expect(read.text()).toBe("Read the post")
    // Two links go to the post, so the button's name says which one, starting with its visible words
    expect(read.attr("aria-label")).toBe(`Read the post: ${TITLE}`)
    expect(read.attr("href")).toBe("/blog/section-nav-stand-in/")
  })

  it("Then the card's reading time is the post's own", () => {
    const post = cheerio.load(
      fs.readFileSync(
        path.join(dir, "blog/section-nav-stand-in/index.html"),
        "utf8"
      )
    )
    expect(blog(".featured-reading-time").text()).toBe(
      post(".article-reading-time").text()
    )
  })

  it("Then the post is not also listed below as a normal card, and the older two are", () => {
    expect(listed(blog)).not.toContain(TITLE)
    expect(listed(blog)).toEqual(expect.arrayContaining(OLDER))
  })

  it("Then there is no link inside a link in the card, and the button is not the only way in", () => {
    expect(blog(".featured-card a a")).toHaveLength(0)
    expect(blog(".featured-card a")).toHaveLength(4) // title, two pills, button
  })

  it("Then the homepage has no big card: it keeps its normal list", () => {
    expect(home(".featured")).toHaveLength(0)
    expect(home(".post-item").length).toBe(3)
  })

  it("Then the list below the big card is headed Earlier posts, since the newest post is above it", () => {
    expect(blog("h2.section-title").text().trim()).toBe("Earlier posts")
    expect(home("h2.section-title").text().trim()).toBe("Latest Posts")
  })
})

describe("The big card at the edge of the 14 days", () => {
  it(
    "Then exactly 14 days after its date, the post still has the big card",
    () => {
      const { blog } = blogPageBuiltAt(at(14 * DAY))
      expect(blog(".featured-card")).toHaveLength(1)
      expect(listed(blog)).not.toContain(TITLE)
    },
    BUILD_MS
  )

  it(
    "Then one second later, the post is a normal card and there is no big card",
    () => {
      const { blog } = blogPageBuiltAt(at(14 * DAY + 1000))
      expect(blog(".featured")).toHaveLength(0)
      expect(listed(blog)[0]).toBe(TITLE)
      expect(listed(blog)).toEqual(expect.arrayContaining(OLDER))
    },
    BUILD_MS
  )

  it(
    "Then a build dated before the post's own date has no big card for it: a future-dated post is a normal card",
    () => {
      const { blog } = blogPageBuiltAt(at(-DAY))
      // The newest post dated by then is a real one, years old, so nobody has the big card
      expect(blog(".featured")).toHaveLength(0)
      expect(listed(blog)).toEqual(expect.arrayContaining([TITLE, ...OLDER]))
    },
    BUILD_MS
  )
})

describe("The normal card, after the 14 days", () => {
  let blog: cheerio.CheerioAPI
  beforeAll(() => {
    ;({ blog } = blogPageBuiltAt(at(30 * DAY)))
  }, BUILD_MS)

  it(
    "Then it has the date, reading time, title link, description and category pills, like every card",
    () => {
      const card = blog(".post-item").first()
      expect(card.find(".post-date").text()).toBe("June 01, 2099")
      expect(card.find(".post-reading-time").text()).toMatch(/^\d+ min read$/)
      expect(card.find("a.post-link").attr("href")).toBe(
        "/blog/section-nav-stand-in/"
      )
      expect(card.find(".post-excerpt").text()).toContain(
        "A stand-in standfirst"
      )
      expect(
        card
          .find(".post-categories a")
          .map((_, el) => blog(el).text())
          .get()
      ).toEqual(["AI", "Career"])
    },
    BUILD_MS
  )

  it("Then there is no New badge on the page", () => {
    expect(blog(".featured-badge")).toHaveLength(0)
    expect(blog("body").text()).not.toContain("Read the post")
  })

  it("Then the list is headed Latest Posts again, with the newest post first", () => {
    expect(blog("h2.section-title").text().trim()).toBe("Latest Posts")
  })
})
