import { describe, it, expect } from "vitest"
import * as fs from "fs"
import * as path from "path"
import {
  parseJobSearch,
  outcomeLabel,
  timingLines,
  type Application,
} from "../data/jobSearch"

const cards = parseJobSearch(
  fs.readFileSync(
    path.join(process.cwd(), "src/tests/fixtures/job-search.json"),
    "utf-8"
  )
).applications
const named = (title: string) => cards.find(c => c.title === title)!
// A closed card is one Oleg closed because no reply came; the number is the days until he stopped waiting
const closed = (days: number | null, firstReply: number | null) =>
  ({
    ...named("Principal Engineer"),
    days_to_outcome: days,
    days_to_first_reply: firstReply,
  }) as Application

describe("Given a card's timing lines", () => {
  it("Then a closed card with no reply says I gave up, never decided", () => {
    expect(timingLines(closed(40, null))).toEqual([
      "No reply after 40 days, so I gave up",
    ])
  })

  it.each([1, 40, 109])(
    "Then a closed card never says Decided (%i days)",
    days => {
      for (const reply of [null, 5]) {
        expect(timingLines(closed(days, reply)).join(" ")).not.toMatch(
          /decided/i
        )
      }
    }
  )

  it("Then a closed card that did get a reply does not claim there was none", () => {
    expect(timingLines(closed(40, 5))).toEqual([
      "First reply after 5 days",
      "I gave up after 40 days",
    ])
  })

  it("Then a closed card with an unknown time says nothing about it", () => {
    expect(timingLines(closed(null, null))).toEqual([])
  })

  it("Then each ended card uses its outcome's own word, never Decided", () => {
    expect(timingLines(named("Director of Engineering"))).toContain(
      "Rejected 22 days after I applied"
    )
    const withdrawn = { ...named("Engineering Director") } as Application
    expect(timingLines(withdrawn)).toContain("Withdrawn after 15 days")
    expect(timingLines(withdrawn).join(" ")).not.toMatch(/closed/i)
  })

  it("Then a rejection that was also the first reply is one line", () => {
    const sameDay = (days: number) =>
      ({
        ...named("Director of Engineering"),
        days_to_first_reply: days,
        days_to_outcome: days,
      }) as Application
    expect(timingLines(sameDay(3))).toEqual(["Rejected 3 days after I applied"])
    expect(timingLines(sameDay(1))).toEqual(["Rejected 1 day after I applied"])
    expect(timingLines(sameDay(0))).toEqual(["Rejected the same day I applied"])
  })

  it("Then a rejection after a different first reply keeps both lines", () => {
    expect(timingLines(named("Director of Engineering"))).toEqual([
      "First reply after 4 days",
      "Rejected 22 days after I applied",
    ])
  })

  it("Then a rejection with no first-reply date says only when it came", () => {
    const d = {
      ...named("Director of Engineering"),
      days_to_first_reply: null,
    } as Application
    expect(timingLines(d)).toEqual(["Rejected 22 days after I applied"])
  })

  it("Then a live card with no reply for 0 days says nothing about the wait", () => {
    const d = {
      ...named("Head of Engineering"),
      no_reply_days: 0,
    } as Application
    expect(timingLines(d)).toEqual([])
    expect(timingLines({ ...d, no_reply_days: 1 } as Application)).toEqual([
      "No reply for 1 day",
    ])
  })

  it("Then a live card says how long it has had no reply, and the labels are In flight and Lost in space", () => {
    expect(timingLines(named("Head of Engineering"))).toEqual([
      "No reply for 12 days",
    ])
    expect(outcomeLabel(named("Head of Engineering"))).toBe("In flight")
    expect(outcomeLabel(named("Lead Engineer"))).toBe("Lost in space")
    expect(outcomeLabel(named("Director of Engineering"))).toBe("Rejected")
    expect(outcomeLabel(named("Engineering Director"))).toBe("Withdrawn")
  })
})
