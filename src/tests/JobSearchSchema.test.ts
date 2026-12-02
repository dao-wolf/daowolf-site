import { describe, it, expect } from "vitest"
import * as fs from "fs"
import * as path from "path"
import { hasJobSearch, parseJobSearch } from "../data/jobSearch"

const fixture = fs.readFileSync(
  path.join(process.cwd(), "src/tests/fixtures/job-search.json"),
  "utf-8"
)
type Json = Record<string, any>
const copy = (): Json => JSON.parse(fixture)
const live = (d: Json) => d.applications[0]
const closed = (d: Json) => d.applications[2]

// The faults the data contract lists (it tested them against its own JSON Schema), plus a currency sign.
const FAULTS: [string, (d: Json) => void][] = [
  ["a company key", d => (live(d).company = "Acme")],
  ["a company key on a closed card", d => (closed(d).company = "Acme")],
  ["a story on a live card", d => (live(d).story = "Some text.")],
  ["free text in industry", d => (live(d).industry = "Banking at Acme")],
  [
    "a dash part in the title",
    d => (live(d).title = "Engineering Manager - Payments"),
  ],
  [
    "brackets in the title",
    d => (live(d).title = "Engineering Manager (London)"),
  ],
  ["a digit-led title", d => (live(d).title = "2nd Line Manager")],
  ["a June month", d => (live(d).applied_month = "2026-06")],
  ["an exact date", d => (live(d).applied_month = "2026-10-14")],
  ["a June week", d => (d.notes[0].week = "2026-W26")],
  ["a closed card marked live", d => (closed(d).outcome = "live")],
  ["an id built from a name", d => (live(d).id = "acme-eng")],
  ["schema_version 1", d => (d.schema_version = 1)],
  ["an extra top-level key", d => (d.extra = true)],
  ["a missing story key", d => delete live(d).story],
  ["a day count on a live card's outcome", d => (live(d).days_to_outcome = 9)],
  ["a no-reply count on a closed card", d => (closed(d).no_reply_days = 3)],
  ["an extra key in stats", d => (d.stats.company = "Acme")],
  ["an extra key in a note", d => (d.notes[0].author = "Someone")],
  ["a currency sign in a story", d => (closed(d).story = "They offered £90k.")],
  ["a dollar sign in a note", d => (d.notes[1].body = "About $5.")],
  ["a euro sign in a key", d => (d["€"] = 1)],
]

describe("Given the job search data file", () => {
  it("Then the fictional fixture is valid", () => {
    expect(parseJobSearch(fixture).applications).toHaveLength(16)
  })

  it("Then the contract's own example is valid", () => {
    const example = {
      schema_version: 2,
      updated_week: "2026-W45",
      applications: [],
      stats: {
        applications: 0,
        human_replies: 0,
        reached_interview: 0,
        final_rounds: 0,
        offers: 0,
        live: 0,
        no_reply_30_days: 0,
        median_days_to_first_reply: null,
        median_based_on: 0,
      },
      notes: [],
    }
    expect(() => parseJobSearch(JSON.stringify(example))).not.toThrow()
  })

  describe.each(FAULTS)("with %s", (_name, plant) => {
    it("Then it is refused", () => {
      const data = copy()
      plant(data)
      expect(() => parseJobSearch(JSON.stringify(data))).toThrow()
    })
  })

  it("Then text that is not JSON is refused", () => {
    expect(() => parseJobSearch("{")).toThrow()
  })
})

// Versions 2 and 3 are both accepted for now, so a version 2 file stays valid and a version 3 file passes. It will
// be narrowed to 3 once the version 3 data is live.
describe("Given the data file's schema version", () => {
  const parseWith = (version: unknown) => {
    const data = copy()
    data.schema_version = version
    return () => parseJobSearch(JSON.stringify(data))
  }

  it.each([2, 3])("Then version %s is accepted", version => {
    expect(parseWith(version)).not.toThrow()
  })

  it.each([1, 4, 0, "3"])("Then version %j is refused", version => {
    expect(parseWith(version)).toThrow()
  })

  it("Then a missing version is refused", () => {
    const data = copy()
    delete data.schema_version
    expect(() => parseJobSearch(JSON.stringify(data))).toThrow()
  })
})

describe("Given the optional fastest rejection in hours", () => {
  const withHours = (change: (stats: Json) => void) => {
    const data = copy()
    data.schema_version = 3
    change(data.stats)
    return JSON.stringify(data)
  }

  it("Then no hours key is accepted, and the stat stays undefined", () => {
    const text = withHours(stats => {
      expect("fastest_rejection_hours" in stats).toBe(false)
    })
    expect(parseJobSearch(text).stats.fastest_rejection_hours).toBeUndefined()
  })

  it.each([6.5, 1, 0.5])("Then %s hours are accepted and kept", hours => {
    const text = withHours(stats => (stats.fastest_rejection_hours = hours))
    expect(parseJobSearch(text).stats.fastest_rejection_hours).toBe(hours)
  })

  it.each([0, -1, -6.5, "6.5", null])("Then %j hours are refused", hours => {
    const text = withHours(stats => (stats.fastest_rejection_hours = hours))
    expect(() => parseJobSearch(text)).toThrow()
  })
})

// The menu needs to know only whether the data file is there, not whether it is valid: an invalid file fails the
// page's own build, so the menu does not parse it on every page.
describe("Given the job search data file may or may not exist", () => {
  const withFile = (file: string | undefined, check: () => void) => {
    const before = process.env.JOB_SEARCH_DATA
    if (file === undefined) delete process.env.JOB_SEARCH_DATA
    else process.env.JOB_SEARCH_DATA = file
    try {
      check()
    } finally {
      if (before === undefined) delete process.env.JOB_SEARCH_DATA
      else process.env.JOB_SEARCH_DATA = before
    }
  }

  it("Then it exists when the file is there, whatever it holds", () => {
    withFile("src/tests/fixtures/job-search.json", () =>
      expect(hasJobSearch()).toBe(true)
    )
    withFile("package.json", () => expect(hasJobSearch()).toBe(true))
  })

  it("Then it does not exist when the file is missing", () => {
    withFile("src/tests/fixtures/no-such-file.json", () =>
      expect(hasJobSearch()).toBe(false)
    )
  })
})
