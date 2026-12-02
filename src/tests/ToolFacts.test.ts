import { describe, it, expect } from "vitest"
import { TOOLS, toolPackage } from "../../scripts/copy-tools.mjs"
import { githubRepo, month, questFacts, toolFacts } from "../data/toolFacts"

// src/data/toolFacts.ts reads a card's version, build month and size from the tool's installed npm package.
describe("toolFacts", () => {
  describe("Given a build date", () => {
    it.each([
      ["2026-01-31", "Jan 2026"],
      ["2026-09-03", "Sep 2026"],
      ["2026-10-28", "Oct 2026"],
      ["2027-12-01", "Dec 2027"],
    ])("Then %s shows as %s, on any Node version", (date, shown) => {
      expect(month(date)).toBe(shown)
    })

    it.each([
      "2026-10-28T12:00:00Z",
      "28/10/2026",
      "2026-13-01",
      "2026-00-10",
      "x2026-10-28",
      "2026-1-28",
      "2026-10-2",
      "",
    ])("Then %j fails the build rather than showing a wrong month", date => {
      expect(() => month(date)).toThrow(/YYYY-MM-DD/)
    })
  })

  describe("Given System Design Quest's chapters", () => {
    const chapter = (challenges: number, kind?: string) => ({
      kind,
      challenges: Array(challenges).fill({}),
    })

    it("Then it counts training chapters (no kind), quests, and every challenge in both", () => {
      const facts = questFacts({
        built: "2026-09-03",
        chapters: [chapter(10), chapter(14), chapter(7, "quest")],
      })
      expect(facts).toEqual({
        built: "Sep 2026",
        size: [
          [2, "chapters"],
          [1, "quests"],
          [31, "challenges"],
        ],
      })
    })

    it("Then a new kind of chapter fails the build, instead of being counted as training", () => {
      expect(() =>
        questFacts({ built: "2026-10-28", chapters: [chapter(3, "exam")] })
      ).toThrow(/"exam"/)
    })
  })

  describe("Given a package's repository field", () => {
    it.each([
      [
        "git+https://github.com/dao-wolf/system-design-quest.git",
        "https://github.com/dao-wolf/system-design-quest",
      ],
      ["https://github.com/dao-wolf/x", "https://github.com/dao-wolf/x"],
      // npm's form for "git@github.com:owner/name.git"
      [
        "git+ssh://git@github.com/Dao-Wolf2/x.git",
        "https://github.com/Dao-Wolf2/x",
      ],
      [
        "https://github.com/dao-wolf/x.y_z",
        "https://github.com/dao-wolf/x.y_z",
      ],
      [
        "https://github.com/dao-wolf/x.github",
        "https://github.com/dao-wolf/x.github",
      ],
    ])("Then %s links to %s", (url, page) => {
      expect(githubRepo("x", url)).toBe(page)
      expect(githubRepo("x", { type: "git", url } as { url: string })).toBe(
        page
      )
    })

    it.each([
      undefined,
      {},
      "",
      "ssh://git@github.com/dao-wolf/x.git",
      "git+ssh://github.com/dao-wolf/x.git",
      "git://github.com/dao-wolf/x.git",
      "github:dao-wolf/x",
      "dao-wolf/x",
      "http://github.com/dao-wolf/x",
      "https://gitlab.com/dao-wolf/x",
      "https://github.com/dao-wolf",
      "https://github.com/dao-wolf/x/tree/main",
      "https://github.com/dao_wolf/x",
      "https://github.com/dao.wolf/x",
      "xhttps://github.com/dao-wolf/x",
      "https://github.com/dao-wolf/x.git/",
    ])(
      "Then %j fails the build, naming the tool, rather than linking nowhere",
      repository => {
        expect(() => githubRepo("some-tool", repository)).toThrow(
          /^some-tool's package names no GitHub repository/
        )
      }
    )
  })

  describe("Given System Design Quest's installed package", () => {
    const facts = toolFacts("system-design-quest")!

    it("Then the version is the one the page serves", () => {
      expect(facts.version).toBe(toolPackage("system-design-quest").version)
    })

    it("Then its source is its GitHub repository's page", () => {
      expect(facts.repo).toBe("https://github.com/dao-wolf/system-design-quest")
    })

    it("Then it has a build month and all three counts", () => {
      expect(facts.built).toMatch(/^[A-Z][a-z]{2} \d{4}$/)
      expect(facts.size!.map(([, what]) => what)).toEqual([
        "chapters",
        "quests",
        "challenges",
      ])
      for (const [count] of facts.size!) expect(count).toBeGreaterThan(0)
    })
  })

  describe("Given a project that isn't an installed tool", () => {
    it("Then there are no facts, so its card shows only what projects.ts says", () => {
      expect(toolFacts("not-a-tool")).toBeUndefined()
      expect(toolFacts("constructor")).toBeUndefined()
    })
  })

  describe("Given every installed tool", () => {
    it.each(Object.keys(TOOLS))(
      "Then %s gets at least its version and source",
      slug => {
        expect(toolFacts(slug)?.version).toBe(toolPackage(slug).version)
        expect(toolFacts(slug)?.repo).toMatch(
          /^https:\/\/github\.com\/dao-wolf\//
        )
      }
    )
  })
})
