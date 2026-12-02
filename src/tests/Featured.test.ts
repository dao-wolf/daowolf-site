import { describe, it, expect } from "vitest"
import { FEATURED_DAYS, pickFeatured } from "../lib/featuredPost"
import { buildNow, TEST_NOW_ENV } from "../lib/buildNow"

const DAY = 24 * 60 * 60 * 1000
const post = (id: string, iso: string) => ({ id, date: new Date(iso) })
const NOW = new Date("2026-12-01T12:00:00.000Z")
const daysBefore = (days: number, extraMs = 0) =>
  new Date(NOW.getTime() - days * DAY - extraMs).toISOString()

describe("The big card for the newest post (unit)", () => {
  describe("Given the rule", () => {
    it("Then it is 14 days", () => {
      expect(FEATURED_DAYS).toBe(14)
    })
  })

  describe("Given one post", () => {
    it("When it is dated today, Then it has the big card", () => {
      expect(pickFeatured([post("a", NOW.toISOString())], NOW)?.id).toBe("a")
    })

    it("When it is 13 days old, Then it has the big card", () => {
      expect(pickFeatured([post("a", daysBefore(13))], NOW)?.id).toBe("a")
    })

    it("When it is exactly 14 days old, Then it still has the big card", () => {
      expect(pickFeatured([post("a", daysBefore(14))], NOW)?.id).toBe("a")
    })

    it("When it is 14 days and one millisecond old, Then it does not", () => {
      expect(pickFeatured([post("a", daysBefore(14, 1))], NOW)).toBeUndefined()
    })

    it("When it is 14 days and one day old, Then it does not", () => {
      expect(pickFeatured([post("a", daysBefore(15))], NOW)).toBeUndefined()
    })

    it("When it is dated in the future, Then it does not", () => {
      expect(
        pickFeatured(
          [post("a", new Date(NOW.getTime() + 1).toISOString())],
          NOW
        )
      ).toBeUndefined()
    })
  })

  describe("Given several posts", () => {
    it("When there is no post in the window, Then there is no big card", () => {
      const posts = [post("a", daysBefore(20)), post("b", daysBefore(400))]
      expect(pickFeatured(posts, NOW)).toBeUndefined()
    })

    it("When there are no posts at all, Then there is no big card", () => {
      expect(pickFeatured([], NOW)).toBeUndefined()
    })

    it("When two are in the window, Then only the newest has it, whatever the list's order", () => {
      const older = post("older", daysBefore(5))
      const newer = post("newer", daysBefore(2))
      expect(pickFeatured([older, newer], NOW)?.id).toBe("newer")
      expect(pickFeatured([newer, older], NOW)?.id).toBe("newer")
    })

    it("When the newest is out of the window, Then no older one gets it", () => {
      // The newest is the only candidate: an older post is older still
      expect(
        pickFeatured(
          [post("a", daysBefore(15)), post("b", daysBefore(30))],
          NOW
        )
      ).toBeUndefined()
    })

    it("When a future-dated post is in the list, Then it is skipped and the newest dated post is judged", () => {
      const future = post("future", new Date(NOW.getTime() + DAY).toISOString())
      const recent = post("recent", daysBefore(3))
      expect(pickFeatured([future, recent], NOW)?.id).toBe("recent")
      expect(
        pickFeatured([future, post("old", daysBefore(30))], NOW)
      ).toBeUndefined()
    })

    it("When two posts share the newest date, Then the first in the list wins", () => {
      const first = post("first", daysBefore(1))
      const second = post("second", daysBefore(1))
      expect(pickFeatured([first, second], NOW)?.id).toBe("first")
    })

    it("When another window is given, Then it is used", () => {
      expect(pickFeatured([post("a", daysBefore(3))], NOW, 2)).toBeUndefined()
      expect(pickFeatured([post("a", daysBefore(2))], NOW, 2)?.id).toBe("a")
    })
  })
})

describe("The date a build is made at (unit)", () => {
  const REAL = new Date("2026-11-17T10:00:00.000Z")

  it("Then a normal build uses the real date, whatever the test variable says", () => {
    expect(buildNow({}, REAL)).toBe(REAL)
    expect(buildNow({ [TEST_NOW_ENV]: "2030-01-01T00:00:00Z" }, REAL)).toBe(
      REAL
    )
    expect(
      buildNow(
        { BLOG_TEST_FIXTURES: "0", [TEST_NOW_ENV]: "2030-01-01T00:00:00Z" },
        REAL
      )
    ).toBe(REAL)
  })

  it("Then a test build uses the date it is given", () => {
    expect(
      buildNow(
        { BLOG_TEST_FIXTURES: "1", [TEST_NOW_ENV]: "2030-01-01T00:00:00Z" },
        REAL
      ).toISOString()
    ).toBe("2030-01-01T00:00:00.000Z")
  })

  it("Then a test build with no date uses the real one", () => {
    expect(buildNow({ BLOG_TEST_FIXTURES: "1" }, REAL)).toBe(REAL)
  })

  it("Then a date that is not a date fails the build, naming the variable", () => {
    expect(() =>
      buildNow({ BLOG_TEST_FIXTURES: "1", [TEST_NOW_ENV]: "tomorrow" }, REAL)
    ).toThrow(/BLOG_TEST_NOW is not a date: tomorrow/)
  })

  it("Then the real date is today's when none is given", () => {
    const before = Date.now()
    const now = buildNow({}).getTime()
    expect(now).toBeGreaterThanOrEqual(before)
    expect(now).toBeLessThanOrEqual(Date.now())
  })
})
