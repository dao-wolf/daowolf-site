import { describe, it, expect } from "vitest"
import { blogSchema } from "../lib/blogSchema"

const schema = blogSchema(["ai", "engineering", "career"])
const post = (extra: Record<string, unknown> = {}) => ({
  title: "A post",
  date: "2026-11-17T12:00:00.000Z",
  categories: ["career"],
  ...extra,
})

describe("Blog post frontmatter (unit)", () => {
  it("When it has a title, a date and one known category, Then it is accepted", () => {
    expect(schema.safeParse(post()).success).toBe(true)
  })

  it("When it has two different known categories, Then it is accepted", () => {
    expect(
      schema.safeParse(post({ categories: ["ai", "career"] })).success
    ).toBe(true)
  })

  it("When a category is not on the list, Then it is refused, so a spelling variant can't make an extra page", () => {
    expect(schema.safeParse(post({ categories: ["careers"] })).success).toBe(
      false
    )
    expect(schema.safeParse(post({ categories: ["Career"] })).success).toBe(
      false
    )
    expect(
      schema.safeParse(post({ categories: ["ai", "nonsense"] })).success
    ).toBe(false)
  })

  it("When it has no category or an empty list, Then it is refused", () => {
    expect(schema.safeParse(post({ categories: undefined })).success).toBe(
      false
    )
    expect(schema.safeParse(post({ categories: [] })).success).toBe(false)
  })

  it("When it has three categories, Then it is refused: one or two", () => {
    expect(
      schema.safeParse(post({ categories: ["ai", "engineering", "career"] }))
        .success
    ).toBe(false)
  })

  it("When a category is repeated, Then it is refused", () => {
    expect(schema.safeParse(post({ categories: ["ai", "ai"] })).success).toBe(
      false
    )
  })

  it("Then a repeated category says so", () => {
    const result = schema.safeParse(post({ categories: ["ai", "ai"] }))
    expect(
      result.success ? [] : result.error.issues.map(i => i.message)
    ).toEqual(["no repeats"])
  })

  it("Then sectionNav is off unless the post turns it on", () => {
    expect(schema.parse(post()).sectionNav).toBe(false)
    expect(schema.parse(post({ sectionNav: true })).sectionNav).toBe(true)
  })

  it("Then sectionLabels are optional short names, as text", () => {
    expect(schema.parse(post()).sectionLabels).toBeUndefined()
    expect(
      schema.parse(post({ sectionLabels: ["One", "Two"] })).sectionLabels
    ).toEqual(["One", "Two"])
    expect(schema.safeParse(post({ sectionLabels: [1] })).success).toBe(false)
  })

  it("Then the date is turned into a Date", () => {
    expect(schema.parse(post()).date).toBeInstanceOf(Date)
  })
})
