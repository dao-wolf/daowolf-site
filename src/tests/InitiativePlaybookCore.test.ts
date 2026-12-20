import { describe, it, expect } from "vitest"
import * as fs from "fs"
import * as path from "path"
import {
  PlaybookError,
  addComment,
  newInitiative,
  setAgreement,
  setOwner,
  toMarkdown,
  toggleMarker,
  toggleSignal,
  validateInitiative,
  validatePack,
} from "../../public/initiative-playbook/core.js"

// The playbook's pure logic, read from the file the site serves. The board in the browser is checked in
// e2e/initiative-playbook.spec.ts.

const packFile = path.join(
  process.cwd(),
  "public",
  "initiative-playbook",
  "pack.json"
)
const realPack = () => JSON.parse(fs.readFileSync(packFile, "utf-8"))

// A small pack of its own, so these tests don't change when the real pack's wording does.
const pack = () =>
  validatePack({
    id: "tiny",
    name: "Tiny",
    phases: [{ id: "p1", label: "One", shape: "diamond" }],
    milestones: [],
    goals: [{ id: "g1", label: "Goal one", phase: "p1" }],
    activities: [{ id: "a1", label: "Activity one", phase: "p1" }],
    signals: [{ id: "s1", label: "Stuck", emoji: "😖", friction: true }],
    markers: [{ id: "m1", label: "Secure", emoji: "🔒" }],
  })

const withItems = (items: unknown) => ({
  ...newInitiative(pack()),
  items,
})

const rejects = (initiative: unknown) =>
  expect(() => validateInitiative(pack(), initiative)).toThrow(PlaybookError)

describe("Given a pack with an emoji", () => {
  const withEmoji = (emoji: unknown) => {
    const bad = realPack()
    bad.signals[0].emoji = emoji
    return bad
  }

  it("Then every emoji in the site's own pack is accepted", () => {
    expect(() => validatePack(realPack())).not.toThrow()
  })

  it("Then an emoji that is not a string is rejected", () => {
    expect(() => validatePack(withEmoji(5))).toThrow(PlaybookError)
    expect(() => validatePack(withEmoji({ x: 1 }))).toThrow(PlaybookError)
    expect(() => validatePack(withEmoji(["😖"]))).toThrow(PlaybookError)
  })

  it("Then a long emoji is rejected", () => {
    expect(() =>
      validatePack(withEmoji('<img src=x onerror="alert(1)">'))
    ).toThrow(/emoji/)
  })

  it("Then a joined emoji such as a family is still accepted", () => {
    expect(() => validatePack(withEmoji("👨‍👩‍👧‍👦"))).not.toThrow()
  })
})

describe("Given an initiative that would break a later load", () => {
  it("Then an entry that is not a plain object is rejected", () => {
    for (const entry of [null, 5, "text", ["yes"]]) {
      rejects(withItems({ g1: entry }))
    }
  })

  it("Then signals, markers or comments that are not lists are rejected", () => {
    rejects(withItems({ g1: { signals: "s1" } }))
    rejects(withItems({ g1: { signals: { s1: true } } }))
    rejects(withItems({ g1: { markers: 5 } }))
    rejects(withItems({ g1: { comments: { text: "hi" } } }))
  })

  it("Then an owner that is not a string is rejected", () => {
    rejects(withItems({ g1: { owner: 5 } }))
    rejects(withItems({ g1: { owner: ["Sam"] } }))
  })

  it("Then a comment that is not an object with text and a date as strings is rejected", () => {
    rejects(withItems({ g1: { comments: [null] } }))
    rejects(withItems({ g1: { comments: ["hi"] } }))
    rejects(withItems({ g1: { comments: [{ at: "2026-01-01" }] } }))
    rejects(withItems({ g1: { comments: [{ text: "hi" }] } }))
    rejects(withItems({ g1: { comments: [{ text: "hi", at: 20260101 }] } }))
  })

  it("Then a well-formed initiative is still accepted", () => {
    const fine = withItems({
      g1: {
        agreed: "yes",
        signals: ["s1"],
        markers: ["m1"],
        owner: "Sam",
        comments: [{ at: "2026-01-01T10:00:00.000Z", text: "hi" }],
      },
      a1: {},
    })
    expect(() => validateInitiative(pack(), fine)).not.toThrow()
  })

  it("Then the sample initiative is still accepted", () => {
    const sample = JSON.parse(
      fs.readFileSync(
        path.join(
          process.cwd(),
          "public",
          "initiative-playbook",
          "sample-initiative.json"
        ),
        "utf-8"
      )
    )
    expect(() => validateInitiative(realPack(), sample)).not.toThrow()
  })
})

describe("Given an initiative whose items is a list", () => {
  it("Then it is rejected, even an empty one", () => {
    rejects(withItems([]))
    rejects(withItems([{ g1: {} }]))
  })
})

describe("Given a change with no item to change", () => {
  const initiative = () => newInitiative(pack())

  it("Then a null or missing id leaves the initiative as it was", () => {
    const before = JSON.stringify(initiative())
    for (const id of [null, undefined, ""]) {
      expect(JSON.stringify(setAgreement(initiative(), id, "yes"))).toBe(before)
      expect(JSON.stringify(toggleSignal(initiative(), id, "s1"))).toBe(before)
      expect(JSON.stringify(toggleMarker(initiative(), id, "m1"))).toBe(before)
      expect(JSON.stringify(setOwner(initiative(), id, "Sam"))).toBe(before)
      expect(JSON.stringify(addComment(initiative(), id, "hi"))).toBe(before)
    }
  })

  it("Then the result of such a change would still be a valid initiative", () => {
    const next = setAgreement(initiative(), null, "yes")
    expect(() => validateInitiative(pack(), next)).not.toThrow()
  })
})

describe("Given an export with items marked 'Not for this initiative'", () => {
  it("Then they keep their owner, tags and comments", () => {
    let initiative = newInitiative(pack())
    initiative = setAgreement(initiative, "g1", "no")
    initiative = setOwner(initiative, "g1", "Sam")
    initiative = toggleSignal(initiative, "g1", "s1")
    initiative = toggleMarker(initiative, "g1", "m1")
    initiative = addComment(
      initiative,
      "g1",
      "Out of scope for now",
      "2026-03-04T09:00:00.000Z"
    )
    const markdown = toMarkdown(pack(), initiative, "2026-12-18")
    const section = markdown.split("**Not for this initiative**")[1]
    expect(section).toContain("- Goal one (owner: Sam · 😖 Stuck, 🔒 Secure)")
    expect(section).toContain("  - 2026-03-04: Out of scope for now")
  })
})
