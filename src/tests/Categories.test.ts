import { describe, it, expect } from "vitest"
import * as fs from "fs"
import * as path from "path"
import categories from "../data/categories.json"
import {
  DENIED_CATEGORY_WORDS,
  categoriesInUse,
  categoryFor,
  categoryProblems,
  categoryUrl,
  type Category,
} from "../lib/categories"

const cat = (slug: string, extra: Partial<Category> = {}): Category => ({
  slug,
  label: slug.toUpperCase(),
  description: `About ${slug}.`,
  vaultTags: [slug],
  ...extra,
})

describe("Blog categories (unit)", () => {
  describe("Given the real list in src/data/categories.json", () => {
    it("Then it has no problems", () => {
      expect(categoryProblems(categories)).toEqual([])
    })

    it("Then it holds the three categories Oleg approved on 17 Nov, and may hold more", () => {
      expect(categories.map(c => c.slug)).toEqual(
        expect.arrayContaining(["ai", "discovery-delivery", "career"])
      )
    })

    it("Then finance, legal and personal appear nowhere in the file, descriptions included", () => {
      const raw = fs
        .readFileSync(
          path.join(process.cwd(), "src/data/categories.json"),
          "utf8"
        )
        .toLowerCase()
      for (const word of DENIED_CATEGORY_WORDS) expect(raw).not.toContain(word)
    })

    it("Then every entry has one short line of description and no em dash", () => {
      for (const c of categories) {
        expect(c.description.length).toBeLessThanOrEqual(100)
        expect(c.description).not.toMatch(/[—–]/)
      }
    })
  })

  describe("Given a list to check", () => {
    it("When the list is empty, Then it is a problem: no post could have a category", () => {
      expect(categoryProblems([])).toEqual(["the list has no categories"])
    })

    it("When it is sound, Then there are no problems", () => {
      expect(categoryProblems([cat("ai"), cat("career-moves")])).toEqual([])
    })

    it("When a slug is not lower-case words joined by hyphens, Then it is a problem", () => {
      for (const slug of [
        "",
        "Career",
        "my category",
        "a--b",
        "-a",
        "a-",
        "a_b",
      ])
        expect(categoryProblems([cat(slug)]).join("|")).toContain(
          "slug must be"
        )
    })

    it("When a slug is missing, Then the problems still name the entry", () => {
      expect(
        categoryProblems([cat("")]).every(p => p.startsWith("(no slug): "))
      ).toBe(true)
    })

    it("When the description is only spaces, Then it counts as empty", () => {
      expect(categoryProblems([cat("ai", { description: "  " })])).toEqual([
        "ai: no description",
      ])
    })

    it("When a slug is listed twice, Then it is a problem", () => {
      expect(categoryProblems([cat("ai"), cat("ai")])).toEqual([
        "ai: listed twice",
      ])
    })

    it("When the label, description or vault tags are empty, Then each is a problem", () => {
      expect(categoryProblems([cat("ai", { label: " " })])).toEqual([
        "ai: no label",
      ])
      expect(categoryProblems([cat("ai", { description: "" })])).toEqual([
        "ai: no description",
      ])
      expect(categoryProblems([cat("ai", { vaultTags: [] })])).toEqual([
        "ai: no vault tags",
      ])
    })

    it("When a denied word is a slug, a label or a vault tag, in any case, Then it is a problem", () => {
      expect(
        categoryProblems([
          cat("finance", { label: "Money", vaultTags: ["money"] }),
        ]).join("|")
      ).toContain('"finance" can never be')
      expect(
        categoryProblems([cat("ok", { label: "Legal" })]).join("|")
      ).toContain('"Legal" can never be')
      expect(
        categoryProblems([cat("ok", { vaultTags: ["x", " Personal "] })]).join(
          "|"
        )
      ).toContain('" Personal " can never be')
      // A word that only contains one is fine
      expect(categoryProblems([cat("personalised-ai")])).toEqual([])
    })

    it("Then the denied words are finance, legal and personal", () => {
      expect(DENIED_CATEGORY_WORDS).toEqual(["finance", "legal", "personal"])
    })
  })

  describe("Given posts and categories", () => {
    const list = [cat("ai"), cat("discovery-delivery"), cat("career")]

    it("Then only categories some post uses are in use, in the list's order", () => {
      const posts = [
        { categories: ["career"] },
        { categories: ["ai", "career"] },
      ]
      expect(categoriesInUse(list, posts).map(c => c.slug)).toEqual([
        "ai",
        "career",
      ])
      expect(categoriesInUse(list, [])).toEqual([])
    })

    it("Then a category's page is /blog/category/<slug>/", () => {
      expect(categoryUrl("ai")).toBe("/blog/category/ai/")
    })

    it("Then a slug finds its category, and an unknown one throws", () => {
      expect(categoryFor(list, "career").label).toBe("CAREER")
      expect(() => categoryFor(list, "nope")).toThrow("Unknown category: nope")
    })
  })
})
