import { describe, it, expect } from "vitest"
import * as fs from "fs"
import * as path from "path"
import {
  parseJobSearch,
  type Application,
  type JobSearch,
} from "../data/jobSearch"
import {
  checkTotals,
  daysSinceMonthEnd,
  flow,
  fullCount,
  FULL_COUNT_OFFSETS,
  pipeline,
  replies,
  score,
  wait,
  MIN_REPLIES,
  type Sentence,
} from "../data/jobViz"

const reachedScreening = (d: JobSearch) =>
  d.applications.filter(c => c.stage_reached !== "applied").length
const text = (s: Sentence) =>
  s.map(p => (typeof p === "string" ? p : p.n)).join("")
const fixture = () =>
  parseJobSearch(
    fs.readFileSync(
      path.join(process.cwd(), "src/tests/fixtures/job-search.json"),
      "utf-8"
    )
  )
// A data set with the stats rebuilt from the cards, so changing a card never trips the totals check by accident
const consistent = (mutate: (d: JobSearch) => void) => {
  const d = fixture()
  mutate(d)
  const stages = ["applied", "screening", "interview", "final", "offer"]
  const days = d.applications
    .map(c => c.days_to_first_reply)
    .filter((x): x is number => x !== null)
    .sort((a, b) => a - b)
  const mid = days.length >> 1
  Object.assign(d.stats, {
    applications: d.applications.length,
    reached_interview: d.applications.filter(
      c => stages.indexOf(c.stage_reached) >= 2
    ).length,
    final_rounds: d.applications.filter(
      c => stages.indexOf(c.stage_reached) >= 3
    ).length,
    offers: d.applications.filter(c => c.stage_reached === "offer").length,
    median_days_to_first_reply: days.length
      ? days.length % 2
        ? days[mid]
        : (days[mid - 1] + days[mid]) / 2
      : null,
    median_based_on: days.length,
  })
  return d
}

describe("Given chart totals that also appear in stats", () => {
  it("Then the fixture agrees with its own stats", () => {
    expect(() => checkTotals(fixture())).not.toThrow()
  })

  it.each([
    ["applications", 99],
    ["reached_interview", 0],
    ["final_rounds", 9],
    ["offers", 4],
    ["median_days_to_first_reply", 77],
    ["median_based_on", 2],
  ])("Then a different %s fails the build", (key, wrong) => {
    const d = fixture()
    ;(d.stats as Record<string, unknown>)[key] = wrong
    expect(() => checkTotals(d)).toThrow(key)
  })
})

describe("Given stats that are impossible for the cards", () => {
  it.each([
    ["live", (d: JobSearch) => (d.stats.live = 9)],
    [
      "human_replies below the exact reply times",
      (d: JobSearch) => (d.stats.human_replies = 3),
    ],
    [
      "human_replies above the applications",
      (d: JobSearch) => (d.stats.human_replies = 99),
    ],
  ])("Then %s fails the build", (_name, plant) => {
    const d = fixture()
    plant(d)
    expect(() => checkTotals(d)).toThrow(/impossible/)
  })
})

describe("Given the score", () => {
  const tile = (d: JobSearch, key: string) =>
    score(d).tiles.find(t => t.key === key)
  const key = (d: JobSearch, kind: string) =>
    score(d).key.find(k => k.kind === kind)
  // The fixture's cards that were given up on, replaced by exactly these: each is a no-reply card closed after `days`
  const gaveUpAfter = (...days: number[]) =>
    consistent(d => {
      const template = d.applications.find(c => c.title === "Lead Engineer")!
      d.applications = d.applications.filter(c => c.outcome !== "closed")
      days.forEach((n, i) =>
        d.applications.push({
          ...template,
          id: `gaveup${i}`.padEnd(8, "0"),
          days_to_outcome: n,
        } as Application)
      )
    })

  it("Then the line counts the applications and says nothing about offers, whether there is one or not", () => {
    expect(text(score(fixture()).line)).toBe(
      "16 applications sent since July 2026."
    )
    const none = consistent(d =>
      d.applications.forEach(c => (c.stage_reached = "applied"))
    )
    expect(text(score(none).line)).toBe("16 applications sent since July 2026.")
  })

  it("Then the line gives the month of the earliest application, from the data", () => {
    const d = consistent(
      x => (x.applications[3].applied_month = "2026-05" as never)
    )
    expect(text(score(d).line)).toContain("sent since May 2026.")
  })

  it("Then the bar has a cell per application, in key order, and the key counts the same cells", () => {
    const s = score(fixture())
    expect(s.cells).toHaveLength(16)
    expect(s.key.reduce((sum, k) => sum + k.n, 0)).toBe(16)
    expect(s.cells.join()).toBe(
      s.key.flatMap(k => Array(k.n).fill(k.kind)).join()
    )
    expect(s.key.map(k => k.kind).slice(0, 3)).toEqual([
      "rejected",
      "flight",
      "lost",
    ])
  })

  it("Then the key gives the plain fact beside each joke", () => {
    const d = gaveUpAfter(120, 95)
    expect(key(d, "rejected")).toMatchObject({
      emoji: "💨",
      text: "fizzled (rejected)",
    })
    expect(key(d, "flight")).toMatchObject({
      emoji: "🚀",
      text: "still in flight (no final answer yet)",
    })
    expect(key(d, "lost")).toMatchObject({
      emoji: "🛰️",
      n: 2,
      text: "lost in space (they went quiet for 3 months or more, so I gave up)",
    })
  })

  // Guard: "3 months or more" only if every card I gave up on is at 90 days or more
  it("Then it says 3 months or more only while every given-up card is at 90 days or more", () => {
    expect(key(gaveUpAfter(90, 200), "lost")!.text).toContain(
      "they went quiet for 3 months or more, so I gave up"
    )
    for (const days of [[89, 200], [30], [90, 89]])
      expect(key(gaveUpAfter(...days), "lost")!.text).toBe(
        "lost in space (they went quiet, so I gave up)"
      )
  })
  it("Then a given-up card that did get a reply, or has no day count, is not called 3 months of silence", () => {
    // The fixture's Principal Engineer was closed after 40 days with a reply on day 5
    expect(key(fixture(), "lost")!.text).not.toContain("3 months")
    const d = gaveUpAfter(120)
    // no day count, and a month that ended only weeks ago: not enough to say it
    Object.assign(d.applications.at(-1)!, {
      days_to_outcome: null,
      applied_month: "2026-10",
    })
    expect(key(d, "lost")!.text).not.toContain("3 months")
  })

  it("Then there are four tiles, shortest to longest, each with its emoji and a note", () => {
    const tiles = score(fixture()).tiles
    expect(tiles.map(t => [t.label, t.emoji])).toEqual([
      ["Fastest rejection", "🏎️"],
      ["Slowest first reply", "🐌"],
      ["Slowest rejection", "🛤️"],
      ["Ghosted", "👻"],
    ])
    for (const t of tiles) {
      expect(t.note.length).toBeGreaterThan(10)
      expect(`${t.label} ${t.value} ${t.note}`).not.toMatch(
        /median|human|\bnoes?\b/i
      )
    }
  })

  it("Then the fastest rejection shows the hours when stats have them, and whole days from the cards without", () => {
    expect(tile(fixture(), "fastest-rejection")).toMatchObject({
      value: "1",
      unit: "day",
    })
    const d = fixture()
    d.stats.fastest_rejection_hours = 6.5
    expect(tile(d, "fastest-rejection")).toMatchObject({
      value: "6.5",
      unit: "hours",
      note: 'From "application received" to "no thanks". Nobody can say hiring is always slow.',
    })
    d.stats.fastest_rejection_hours = 1
    expect(tile(d, "fastest-rejection")!.unit).toBe("hour")
    const sameDay = consistent(x =>
      x.applications.forEach(c => {
        if (c.outcome === "rejected") c.days_to_outcome = 0
      })
    )
    expect(tile(sameDay, "fastest-rejection")).toMatchObject({
      value: "0",
      unit: "days",
    })
  })
  it("Then the fastest rejection ignores a withdrawn card and a rejection without a date, and is left out with none", () => {
    const d = fixture()
    d.applications.forEach(c => {
      if (c.outcome === "withdrawn")
        (c as { days_to_outcome: number | null }).days_to_outcome = 0
      if (c.outcome === "rejected")
        (c as { days_to_outcome: number | null }).days_to_outcome = null
    })
    expect(tile(d, "fastest-rejection")).toBeUndefined()
    expect(tile(d, "slowest-rejection")).toBeUndefined()
  })

  // Guard: "It led to an interview" only if the slowest reply's card reached an interview or beyond
  it("Then the slowest reply says it led to an interview only if its card reached one", () => {
    expect(tile(fixture(), "slowest-reply")).toMatchObject({
      value: "6",
      note: "It led to an interview, so a slow reply isn't always bad news.",
    })
    const stuck = fixture()
    const slowest = stuck.applications.find(c => c.days_to_first_reply === 6)!
    slowest.stage_reached = "screening"
    expect(tile(stuck, "slowest-reply")!.note).toBe(
      "The longest I waited for a first reply."
    )
  })
  it("Then a tie for the slowest reply needs every card on the tie to have reached an interview", () => {
    const d = fixture()
    const twin = {
      ...d.applications.find(c => c.days_to_first_reply === 6)!,
      id: "twin0000",
      stage_reached: "applied",
    } as Application
    d.applications.push(twin)
    expect(tile(d, "slowest-reply")!.note).not.toContain("interview")
  })

  it("Then the slowest rejection says how far that application got, and nothing when it never got past applying", () => {
    expect(tile(fixture(), "slowest-rejection")).toMatchObject({
      value: "30",
      note: "From applying to turned down, via a final round. The long way round.",
    })
    const d = fixture()
    d.applications.forEach(c => {
      if (c.outcome === "rejected" && c.days_to_outcome === 30)
        c.days_to_outcome = 21
    })
    expect(tile(d, "slowest-rejection")).toMatchObject({
      value: "22",
      note: "From applying to turned down, via an interview. The long way round.",
    })
    const first = consistent(x =>
      x.applications.forEach(c => {
        if (c.outcome === "rejected") c.stage_reached = "applied"
      })
    )
    expect(tile(first, "slowest-rejection")!.note).toBe(
      "From applying to turned down. The long way round."
    )
  })

  it("Then Ghosted counts from stats and splits only while the cards add up to it", () => {
    const d = fixture()
    // the fixture has 1 live card at 12 days and 1 closed at 95 days: put one live card past a month and one given up
    d.applications.find(c => c.state === "live")!.no_reply_days = 43
    d.stats.no_reply_30_days = 2
    expect(tile(d, "ghosted")).toMatchObject({
      value: "2",
      unit: "applications",
      note: "No reply for 30 days or more: I gave up on 1, and 1 is still in flight.",
    })
    d.stats.no_reply_30_days = 5
    expect(tile(d, "ghosted")!.note).toBe("No reply for 30 days or more.")
    d.stats.no_reply_30_days = 1
    expect(tile(d, "ghosted")).toMatchObject({
      value: "1",
      unit: "application",
    })
  })

  it("Then it defines a reply under the tiles, with the replies from stats", () => {
    expect(score(fixture()).replies).toBe(
      '11 of the 16 got a reply, even if it was a standard rejection. Automatic "we got your application" emails don\'t count.'
    )
  })

  it("Then no applications gives a neutral line and no bar, key or definition", () => {
    const d = consistent(x => (x.applications = []))
    const s = score(d)
    expect(text(s.line)).toBe("No applications yet.")
    expect(s.cells).toEqual([])
    expect(s.key).toEqual([])
    expect(s.replies).toBeNull()
  })
})

describe("Given the pipeline", () => {
  it("Then live cards come first, then the newest month", () => {
    const applied = pipeline(fixture()).columns[0].cards
    expect(applied.map(c => c.state).join()).toMatch(/^(live,)+(closed,?)+$/)
    const closed = applied
      .filter(c => c.state === "closed")
      .map(c => c.applied_month)
    expect([...closed].sort().reverse()).toEqual(closed)
  })
  it("Then the conclusion says where the live ones wait and how far anything got, from the cards", () => {
    expect(text(pipeline(fixture()).meaning)).toBe(
      "Most are waiting to hear anything at all: 4 of the 5 in flight."
    )
  })
  it("Then a live card at the first stage that has had a first reply is not counted as waiting to hear anything", () => {
    const d = consistent(x => {
      const card = x.applications.find(
        c =>
          c.state === "live" &&
          c.stage_reached === "applied" &&
          c.days_to_first_reply === null
      )!
      card.days_to_first_reply = 3
    })
    expect(text(pipeline(d).meaning)).toBe(
      "Most are waiting to hear anything at all: 3 of the 5 in flight."
    )
  })
  it("Then it stops saying most wait at the first stage when they do not", () => {
    const d = consistent(x =>
      x.applications.forEach(
        c => c.state === "live" && (c.stage_reached = "interview")
      )
    )
    expect(text(pipeline(d).meaning)).not.toMatch(/^Most/)
    expect(text(pipeline(d).meaning)).toContain(
      "in flight are waiting to hear anything at all"
    )
  })
  it("Then no live applications and no one further have neutral wording", () => {
    const d = consistent(x =>
      x.applications.forEach(
        c => (
          ((c as { state: string }).state = "closed"),
          ((c as { outcome: string }).outcome = "rejected"),
          ((c as { stage_reached: string }).stage_reached = "applied"),
          ((c as { no_reply_days: null }).no_reply_days = null)
        )
      )
    )
    expect(text(pipeline(d).meaning)).toBe(
      "No application is in flight right now."
    )
  })
  it("Then the conclusion no longer says how far anything got or whether an offer has come", () => {
    const sets = [fixture(), consistent(x => (x.applications.length = 3))]
    const d = consistent(x =>
      x.applications.forEach(c => {
        if (c.state === "live") c.stage_reached = "interview"
      })
    )
    sets.push(d)
    for (const set of sets)
      expect(text(pipeline(set).meaning)).not.toMatch(
        /got past the application|reached an offer|none has/i
      )
  })
  it("Then the answer counts live cards", () => {
    expect(text(pipeline(fixture()).answer)).toBe(
      "5 of 16 are still in flight. 11 are over: 7 rejected, I gave up on 2, and 2 withdrawn."
    )
  })
})

describe("Given the flow", () => {
  it("Then it claims most stop at the application only when most ended applications did", () => {
    expect(text(flow(fixture()).answer)).toBe("7 of 16 got further.")
    expect(text(flow(fixture()).meaning)).toBe(
      "Of the 7 that got in, 5 reached an interview."
    )
    const d = consistent(x =>
      x.applications.forEach(
        c =>
          c.state === "closed" &&
          c.stage_reached !== "offer" &&
          ((c as { stage_reached: string }).stage_reached = "applied")
      )
    )
    expect(text(flow(d).answer)).toMatch(
      /^Most stop at the application: only \d+ of 16 got further\.$/
    )
    expect(text(flow(d).meaning)).toBe(
      "Getting in the door was the hard part. Of the 2 that got in, 2 reached an interview."
    )
  })
  it("Then the meaning line names who got in and who reached an interview, and does not mention offers", () => {
    // 5 got past the first stage, 4 of them to an interview, no offer; most ended applications stopped at the first stage
    const d = consistent(x =>
      x.applications.forEach((c, i) => {
        const to = [
          "interview",
          "interview",
          "interview",
          "interview",
          "screening",
        ][i]
        ;(c as { stage_reached: string }).stage_reached = to ?? "applied"
      })
    )
    expect(text(flow(d).meaning)).toBe(
      "Getting in the door was the hard part. Of the 5 that got in, 4 reached an interview."
    )
  })
  it("Then the meaning line is worded the same with offers on the board and with no interview", () => {
    const stages = (to: string[]) =>
      consistent(x =>
        x.applications.forEach(
          (c, i) =>
            ((c as { stage_reached: string }).stage_reached =
              to[i] ?? "applied")
        )
      )
    expect(
      text(flow(stages(["offer", "offer", "interview", "screening"])).meaning)
    ).toContain("Of the 4 that got in, 3 reached an interview.")
    expect(
      text(flow(stages(["screening", "screening", "screening"])).meaning)
    ).toContain("Of the 3 that got in, none has reached an interview yet.")
    expect(text(flow(stages(["offer"])).meaning)).toContain(
      "Of the 1 that got in, 1 reached an interview."
    )
  })
  it("Then neither version of the meaning line talks about talking to people", () => {
    const hard = consistent(x =>
      x.applications.forEach(
        c => ((c as { stage_reached: string }).stage_reached = "applied")
      )
    )
    hard.applications[0] = {
      ...hard.applications[0],
      stage_reached: "interview",
    }
    for (const d of [fixture(), hard])
      expect(text(flow(d).meaning)).not.toMatch(/talking to people/)
  })
  it("Then it stops saying so when most get past", () => {
    const d = consistent(x =>
      x.applications.forEach(
        c =>
          (c.stage_reached =
            c.stage_reached === "applied" ? "screening" : c.stage_reached)
      )
    )
    expect(text(flow(d).answer)).toBe("16 of 16 got further.")
    expect(text(flow(d).meaning)).not.toMatch(/hard/)
  })
  it("Then a batch that is all still live does not claim most stopped", () => {
    const d = consistent(x =>
      x.applications.forEach(
        c => (
          ((c as { state: string }).state = "live"),
          ((c as { outcome: string }).outcome = "live"),
          ((c as { days_to_outcome: null }).days_to_outcome = null),
          ((c as { story: null }).story = null),
          ((c as { stage_reached: string }).stage_reached = "applied")
        )
      )
    )
    expect(text(flow(d).answer)).not.toMatch(/Most stop/)
  })
  it("Then nothing past the first stage gets a neutral sentence", () => {
    const d = consistent(x =>
      x.applications.forEach(c => (c.stage_reached = "applied"))
    )
    expect(text(flow(d).meaning)).toBe(
      "Nothing has got past the application stage yet."
    )
  })
  it("Then the biggest drop is the largest stopped band", () => {
    const f = flow(fixture())
    const key = f.nodes.find(x => x.id === f.biggest)!
    expect(key.kind).toBe("stop")
    expect(
      f.nodes
        .filter(x => x.kind === "stop")
        .every(x => x.counted <= key.counted)
    ).toBe(true)
  })
})

// The flow's three side nodes after the application stage say where applications stopped. The label is fixed text over
// a count, so it has to be true of every card in the count: a live application has not stopped.
describe("Given a flow node that holds live applications", () => {
  const SIDE = [
    ["S2", "screening", "screening"],
    ["S3", "interview", "interview"],
    ["S4", "final", "final round"],
  ] as const
  // The fixture with exactly `live` live and `ended` ended cards stopping at `stage`
  const holding = (stage: string, live: number, ended: number) =>
    consistent(x => {
      x.applications = x.applications.filter(c => c.stage_reached !== stage)
      const liveCard = x.applications.find(c => c.state === "live")!
      const endedCard = x.applications.find(c => c.outcome === "rejected")!
      const add = (template: Application, k: number) =>
        x.applications.push({
          ...template,
          id: `${stage.slice(0, 3)}${template.state[0]}${k}`.padEnd(8, "0"),
          stage_reached: stage,
          ...(template.state === "live" ? { days_to_first_reply: null } : {}),
        } as Application)
      for (let k = 0; k < live; k++) add(liveCard, k)
      for (let k = 0; k < ended; k++) add(endedCard, k)
    })
  const node = (d: JobSearch, id: string) =>
    flow(d).nodes.find(x => x.id === id)!

  it.each(SIDE)(
    "Then a live application at %s alone reads Still at, not Stopped at",
    (id, stage, where) => {
      const d = holding(stage, 1, 0)
      expect(node(d, id).label).toBe(`Still at ${where}`)
      expect(node(d, id).v).toBe(1)
    }
  )
  // Rejected after X only when every card that ended at that stage was a rejection (screening keeps Stopped at)
  const ENDED = {
    S2: (where: string) => `Stopped at ${where}`,
    S3: (where: string) => `Rejected after ${where}`,
    S4: (where: string) => `Rejected after ${where}`,
  } as const
  it.each(SIDE)(
    "Then only rejected applications at %s read as the node's rejected wording",
    (id, stage, where) => {
      expect(node(holding(stage, 0, 2), id).label).toBe(
        ENDED[id as keyof typeof ENDED](where)
      )
    }
  )
  it.each(SIDE.filter(([id]) => id !== "S2"))(
    "Then any ended application at %s that was not a rejection keeps Stopped at",
    (id, stage, where) => {
      for (const outcome of ["closed", "withdrawn", "accepted"] as const) {
        const d = holding(stage, 0, 2)
        d.applications.find(
          c => c.stage_reached === stage && c.state === "closed"
        )!.outcome = outcome
        expect(node(d, id).label, outcome).toBe(`Stopped at ${where}`)
      }
    }
  )
  it.each(SIDE.filter(([id]) => id !== "S2"))(
    "Then live and ended together at %s never read Rejected after",
    (id, stage) => {
      expect(node(holding(stage, 1, 2), id).label).not.toMatch(
        /^Rejected after/
      )
    }
  )
  it.each(SIDE)(
    "Then live and ended together at %s read Stopped or still at",
    (id, stage, where) => {
      expect(node(holding(stage, 2, 1), id).label).toBe(
        `Stopped or still at ${where}`
      )
    }
  )
  it.each(SIDE)(
    "Then an empty %s still reads Stopped at, with a count of 0",
    (id, stage, where) => {
      const d = holding(stage, 0, 0)
      expect(node(d, id).label).toBe(`Stopped at ${where}`)
      expect(node(d, id).v).toBe(0)
    }
  )

  // The guardrail: for every mix of live and ended cards at every stage, a node labelled Stopped holds no live card.
  it("Then a live card is never counted under a node labelled Stopped", () => {
    const sets = [fixture()]
    for (const [, stage] of SIDE)
      for (const live of [0, 1, 3])
        for (const ended of [0, 1, 3]) sets.push(holding(stage, live, ended))
    let checked = 0
    for (const d of sets)
      for (const [id, stage] of SIDE) {
        const n = node(d, id)
        const liveHere = d.applications.filter(
          c => c.stage_reached === stage && c.state === "live"
        ).length
        expect(n.v).toBe(
          d.applications.filter(c => c.stage_reached === stage).length
        )
        if (/^(Stopped at|Rejected after) /.test(n.label))
          expect(liveHere).toBe(0)
        else expect(liveHere).toBeGreaterThan(0)
        if (/^Still at /.test(n.label)) expect(liveHere).toBe(n.v)
        checked++
      }
    expect(checked).toBe(sets.length * 3)
  })

  it("Then the first stop, whose count comes from replies, is judged on the cards it must hold", () => {
    const S1 = (d: JobSearch) => node(d, "S1").label
    // Four rejections at the first stage account for every reply that went no further: none of it can be live
    expect(S1(fixture())).toBe("Rejected in the 1st reply")
    // A live application at the first stage that has a dated reply is in the count, so it is no longer all stopped
    const replied = consistent(x => {
      ;(
        x.applications[0] as { days_to_first_reply: number | null }
      ).days_to_first_reply = 2
    })
    replied.stats.human_replies += 1
    expect(S1(replied)).toBe(
      "Rejected in the 1st reply, or still at the application stage"
    )
    // When every reply that stopped there is a live one, it is Still
    const allLive = consistent(x =>
      x.applications.forEach(c => {
        if (c.outcome === "rejected" && c.stage_reached === "applied") {
          Object.assign(c, {
            state: "live",
            outcome: "live",
            days_to_outcome: null,
            story: null,
            no_reply_days: 3,
          })
        }
      })
    )
    expect(S1(allLive)).toBe("Still at the application stage")
    // A reply with no date could belong to a live card or an ended one: do not claim it stopped
    const unknown = fixture()
    unknown.stats.human_replies += 1
    expect(S1(unknown)).toBe(
      "Rejected in the 1st reply, or still at the application stage"
    )
  })

  it("Then the first stop is judged on what the cards can show: a rejection is a reply even without a date", () => {
    const S1 = (d: JobSearch) => node(d, "S1").label
    // A rejected application whose dates are unknown still counts as a reply that stopped there, so every one of the
    // four replies at the first stage is an ended card
    const undated = fixture()
    const r = undated.applications.find(
      c => c.outcome === "rejected" && c.stage_reached === "applied"
    ) as { days_to_first_reply: number | null; days_to_outcome: number | null }
    r.days_to_first_reply = null
    r.days_to_outcome = null
    expect(S1(undated)).toBe("Rejected in the 1st reply")
    // An extra reply whose card is unknown can't be a live one when no live card is at the first stage
    const noLive = fixture()
    for (const c of noLive.applications)
      if (c.state === "live" && c.stage_reached === "applied")
        c.stage_reached = "screening"
    // The four rejections are replies at the first stage, and one more reply there has no card we can name
    noLive.stats.human_replies = reachedScreening(noLive) + 5
    expect(node(noLive, "S1").v).toBe(5)
    expect(S1(noLive)).toBe("Rejected in the 1st reply")
    // ...and with no ended, undated card to hold it, it must be a live one: all of what is there is live
    const onlyLive = fixture()
    for (const c of onlyLive.applications) {
      if (c.outcome === "rejected" && c.stage_reached === "applied")
        c.stage_reached = "screening"
      if (c.state === "closed" && c.stage_reached === "applied")
        c.stage_reached = "interview"
    }
    onlyLive.stats.human_replies = reachedScreening(onlyLive) + 1
    expect(node(onlyLive, "S1").v).toBe(1)
    expect(S1(onlyLive)).toBe("Still at the application stage")
  })

  it("Then a node of live applications only is not a drop: it can't be the biggest, or look stopped", () => {
    // Five live at interview would be the biggest stop by count, but none of them has stopped
    const d = holding("interview", 5, 0)
    const f = flow(d)
    const live = f.nodes.find(x => x.id === "S3")!
    expect(live.kind).toBe("still")
    expect(f.biggest).not.toBe("S3")
    expect(f.nodes.find(x => x.id === f.biggest)!.kind).toBe("stop")
  })
  it("Then a mix is ranked by the applications that did stop, so live ones can't make it the biggest", () => {
    const d = holding("interview", 4, 1)
    const e = holding("screening", 0, 3)
    for (const x of [d, e]) x.stats.human_replies = x.applications.length
    // 5 at interview (4 live, 1 stopped) against 3 stopped at screening
    const both = consistent(x => {
      x.applications = [
        ...holding("interview", 4, 1).applications.filter(
          c => c.stage_reached === "interview"
        ),
        ...holding("screening", 0, 3).applications.filter(
          c => c.stage_reached === "screening"
        ),
      ]
    })
    both.stats.human_replies = both.applications.length
    const f = flow(both)
    expect(f.nodes.find(x => x.id === "S3")!.label).toBe(
      "Stopped or still at interview"
    )
    expect(f.biggest).toBe("S2")
  })
})

describe("Given heard nothing", () => {
  // Reply days given to the cards that have a first reply, in order; the others keep none
  const replyDays = (days: number[]) =>
    consistent(x => {
      let i = 0
      x.applications.forEach(c => {
        c.days_to_first_reply =
          c.days_to_first_reply === null ? null : (days[i++] ?? null)
      })
    })
  const cards = (d: JobSearch) =>
    d.applications.filter(c => c.days_to_first_reply !== null)

  it("Then the rows are a week, two weeks (when a reply came later) and the last reply, and add up", () => {
    const d = replyDays([1, 2, 3, 4, 5, 6, 8, 12, 20, 26])
    const w = wait(d)
    expect(w.rows.map(r => r.label)).toEqual([
      "No reply after 7 days",
      "No reply after 2 weeks",
      "No reply after 26 days, my slowest first reply",
    ])
    for (const r of w.rows) expect(r.total).toBe(r.later + r.flight + r.gaveUp)
    expect(w.rows[0].later).toBe(
      cards(d).filter(c => c.days_to_first_reply! > 7).length
    )
    expect(w.rows[2].later).toBe(0)
  })
  it("Then with a reply on day 4 at most there is one row, the last", () => {
    const w = wait(fixture())
    expect(w.rows.map(r => r.label)).toEqual([
      "No reply after 6 days, my slowest first reply",
    ])
  })
  it("Then the answer says not at two weeks while some replied later, from the counts", () => {
    const d = replyDays([1, 2, 3, 4, 5, 6, 8, 12, 20, 26])
    const w = wait(d)
    const row = w.rows[1]
    expect(row.later).toBeGreaterThan(0)
    expect(text(w.answer)).toBe(
      `Not at two weeks: ${row.later} of the ${row.total} with no reply by then got one later. After 26 days, nothing has come back.`
    )
    expect(text(w.meaning)).toContain(
      "Two weeks of silence didn't mean it was over."
    )
    expect(text(w.meaning)).toContain("A month of silence has, so far.")
  })
  // Guard: "A month of silence has" only while no first reply came after a month
  it("Then it stops saying a month of silence has been the end once a reply came after a month", () => {
    const d = replyDays([1, 2, 3, 4, 5, 6, 8, 12, 20, 31])
    expect(text(wait(d).meaning)).not.toContain("A month of silence has")
    expect(text(wait(d).meaning)).toContain(
      "Two weeks of silence didn't mean it was over."
    )
  })
  it("Then the meaning counts the cards given up on, in words, and says 3 months only while all are that old", () => {
    const d = replyDays([1, 2, 3, 4, 5, 6, 8, 12, 20, 26])
    expect(text(wait(d).meaning)).toContain(
      "I tracked one of them for 3 months or more before admitting they were lost in space. A month would have told me the same."
    )
    const young = replyDays([1, 2, 3, 4, 5, 6, 8, 12, 20, 26])
    young.applications.find(
      c => c.outcome === "closed" && c.days_to_first_reply === null
    )!.days_to_outcome = 60
    expect(text(wait(young).meaning)).toContain(
      "for a long time before admitting"
    )
    expect(text(wait(young).meaning)).not.toContain("3 months")
  })
  it("Then without anyone given up on, it drops the sentence about them", () => {
    const d = replyDays([1, 2, 3, 4, 5, 6, 8, 12, 20, 26])
    d.applications = d.applications.filter(
      c => !(c.outcome === "closed" && c.days_to_first_reply === null)
    )
    expect(text(wait(d).meaning)).not.toMatch(/lost in space|told me the same/)
    expect(text(wait(d).meaning)).toContain("hold tight")
  })
  it("Then too few first replies says it is too early, with no rows to draw", () => {
    const d = consistent(x =>
      x.applications.forEach(c => (c.days_to_first_reply = null))
    )
    expect(MIN_REPLIES).toBe(8)
    expect(text(wait(d).answer)).toBe(
      "Too few first replies with exact dates to say how long to wait yet."
    )
    expect(wait(d).rows).toEqual([])
    expect(wait(d).enough).toBe(false)
  })
  it("Then an unknown reply time is left out, never counted as zero", () => {
    const d = fixture()
    d.applications.find(c => c.days_to_first_reply === 3)!.days_to_first_reply =
      null
    expect(wait(d).days).not.toContain(0)
    expect(wait(d).R).toBe(wait(fixture()).R - 1)
  })
})

describe("Given the reply section", () => {
  // Every dated first reply on day 4, so the middle values are the same
  const allOn = (day: number, tweak: (d: JobSearch) => void = () => {}) => {
    const d = fixture()
    d.applications.forEach(c => {
      if (c.days_to_first_reply !== null) c.days_to_first_reply = day
    })
    tweak(d)
    return d
  }
  const moved = (d: JobSearch) =>
    d.applications.filter(c => c.stage_reached !== "applied")

  it("Then the two rows are the rejected in the first reply and those that moved forward, with the days from the cards", () => {
    const r = replies(fixture())
    expect(r.rows.map(x => [x.label, x.sub])).toEqual([
      ["Rejected in the 1st reply", "4 with dates"],
      ["Moved forward", ""],
    ])
    expect(r.rows[0].days).toEqual([1, 1, 3, 5])
    expect(r.rows[1].days.length).toBe(6)
    // Row markers say how many came within the cut, and the axis runs to a multiple of 5
    expect(r.cut).toBe(4)
    expect(r.rows[0].mark).toBe("3 of 4 within 4 days")
    expect(r.max).toBe(10)
  })
  it("Then no job title or company is anywhere in what the section carries", () => {
    const r = JSON.stringify(replies(fixture()))
    for (const c of fixture().applications) expect(r).not.toContain(c.title)
  })

  // Guard: "Not in my search" only while both groups' middle values are within 2 days of each other and at least 5
  // replies moved forward; otherwise "Too early to say", and the numbers still show
  it("Then it says Not in my search while the middle values are alike and 5 or more moved forward", () => {
    const d = allOn(4)
    expect(moved(d).length).toBeGreaterThanOrEqual(5)
    expect(text(replies(d).answer)).toBe(
      "Not in my search. Good news and bad news both turned up quickly: 4 of the 4 first-reply rejections with dates came within 4 days, and so did 6 of the 6 that moved forward."
    )
  })
  it("Then middle values 2 days apart still read as alike, and 3 days apart do not", () => {
    const apart = (gap: number) =>
      allOn(4, d =>
        d.applications.forEach(c => {
          if (c.stage_reached !== "applied" && c.days_to_first_reply !== null)
            c.days_to_first_reply = 4 + gap
        })
      )
    expect(text(replies(apart(2)).answer)).toMatch(/^Not in my search\./)
    expect(text(replies(apart(3)).answer)).toMatch(/^Too early to say\. /)
  })
  it("Then fewer than 5 that moved forward says Too early to say, and the numbers still show", () => {
    const d = allOn(4, x => {
      let keep = 4
      x.applications = x.applications.filter(
        c => c.stage_reached === "applied" || keep-- > 0
      )
    })
    expect(moved(d).length).toBe(4)
    // One of the four has no date, so the 4 that moved forward are 3 with dates
    expect(text(replies(d).answer)).toBe(
      "Too early to say. 4 of the 4 first-reply rejections with dates came within 4 days, against 3 of the 3 that moved forward."
    )
  })
  it("Then the meaning drops the fast-rejection reassurance when it says Too early to say", () => {
    const d = allOn(
      4,
      x =>
        (x.applications = x.applications.filter(
          c => c.stage_reached === "applied"
        ))
    )
    expect(text(replies(d).meaning)).not.toContain(
      "A fast rejection says very little"
    )
    expect(text(replies(fixture()).meaning)).toContain(
      "A fast rejection says very little, so don't take it personally."
    )
  })
  // Guard: "It led to an interview" only if the slowest reply's card reached interview or beyond
  it("Then the slowest reply led to an interview only if its card reached one", () => {
    expect(text(replies(fixture()).meaning)).toContain(
      "my slowest first reply, after 6 days, led to an interview."
    )
    const d = fixture()
    d.applications.find(c => c.days_to_first_reply === 6)!.stage_reached =
      "screening"
    expect(text(replies(d).meaning)).toContain(
      "my slowest first reply came after 6 days."
    )
    expect(text(replies(d).meaning)).not.toContain("interview")
    // The old words are gone, in both cases
    for (const x of [fixture(), d])
      expect(text(replies(x).meaning)).not.toContain("reply of all")
  })
  it("Then the answer keeps the gold number on 'N of the M', and says first-reply rejections with dates", () => {
    const r = replies(allOn(4))
    const gold = r.answer
      .filter((p): p is { n: string } => typeof p !== "string")
      .map(p => p.n)
    expect(gold).toEqual(["4 of the 4", "6 of the 6"])
    const words = text(r.answer)
    expect(words).toContain("first-reply rejections with dates came within")
    expect(words).not.toContain(" rejections came within")
  })
  it("Then the caption counts the replies that were the rejection, the undated ones and those that moved forward", () => {
    expect(replies(fixture()).caption).toBe(
      "For 4 of the 11 replies, the first reply was the rejection. Only 7 moved forward, so this is a first look, not a rule."
    )
    const d = fixture()
    d.applications.find(
      c => c.outcome === "rejected" && c.stage_reached === "applied"
    )!.days_to_first_reply = null
    expect(replies(d).caption).toContain(
      "1 of those has no recorded date, so it isn't shown."
    )
  })
  it("Then no replies has a neutral sentence", () => {
    const d = consistent(x => (x.applications = []))
    d.stats.human_replies = 0
    expect(text(replies(d).answer)).toBe("No replies yet.")
    expect(text(replies(d).meaning)).toBe("No replies yet.")
  })
})

// Accuracy fixes: dates that are missing are said so, and no group is judged on cards still in flight
describe("Given cards with no exact dates", () => {
  const key = (d: JobSearch, kind: string) =>
    score(d).key.find(k => k.kind === kind)
  const tile = (d: JobSearch, k: string) =>
    score(d).tiles.find(t => t.key === k)
  // The fixture's week is 2026-W45, which starts on 2 Nov 2026
  const undatedGaveUp = (month: string) =>
    consistent(d => {
      const template = d.applications.find(c => c.title === "Lead Engineer")!
      d.applications = d.applications.filter(c => c.outcome !== "closed")
      d.applications.push({
        ...template,
        id: "undated0",
        applied_month: month,
        days_to_outcome: null,
      } as Application)
    })

  it("Then the days from the end of an applied month to the start of the week are counted", () => {
    expect(daysSinceMonthEnd("2026-07", "2026-W45")).toBe(94)
    expect(daysSinceMonthEnd("2026-10", "2026-W45")).toBe(2)
    expect(daysSinceMonthEnd("2026-12", "2027-W01")).toBe(4)
  })

  it("Then a given-up card with no day count is called 3 months of silence only if its month ended 90 days before the week", () => {
    expect(key(undatedGaveUp("2026-07"), "lost")!.text).toBe(
      "lost in space (they went quiet for 3 months or more, so I gave up)"
    )
    for (const recent of ["2026-08", "2026-09", "2026-10"])
      expect(key(undatedGaveUp(recent), "lost")!.text).toBe(
        "lost in space (they went quiet, so I gave up)"
      )
  })

  it("Then Heard nothing counts only the given-up cards that are in its bars, the ones with dates", () => {
    const d = fixture()
    // add a second given-up card with no day count: still "one of them"
    const extra = {
      ...d.applications.find(
        c => c.outcome === "closed" && c.days_to_first_reply === null
      )!,
      id: "undated1",
      days_to_outcome: null,
    } as Application
    d.applications.push(extra)
    expect(text(wait(d).meaning)).toContain(
      "I tracked one of them for 3 months or more"
    )
  })

  it("Then the caption counts the cards with no recorded date that the bars leave out, dropping a group that is zero", () => {
    const base = fixture()
    const rejected = base.applications.find(
      c => c.outcome === "rejected" && c.stage_reached === "applied"
    )!
    const live = base.applications.find(c => c.state === "live")!
    const gave = base.applications.find(
      c => c.outcome === "closed" && c.days_to_first_reply === null
    )!
    const caption = (r: number, g: number, l: number) => {
      const d = fixture()
      const copy = (c: Application, i: number, patch: object) =>
        ({
          ...c,
          id: `u${r}${g}${l}${i}`.padEnd(8, "0"),
          ...patch,
        }) as Application
      for (let i = 0; i < r; i++)
        d.applications.push(
          copy(rejected, i, {
            days_to_first_reply: null,
            days_to_outcome: null,
          })
        )
      for (let i = 0; i < g; i++)
        d.applications.push(copy(gave, 10 + i, { days_to_outcome: null }))
      for (let i = 0; i < l; i++)
        d.applications.push(
          copy(live, 20 + i, { no_reply_days: null, days_to_first_reply: null })
        )
      return wait(d).caption
    }
    expect(caption(3, 0, 0)).toBe(
      "One person's search, not a rule. Only applications with exact dates are counted."
    )
    // The fixture has one card given up on with a day count: undated ones are added to the total
    expect(caption(3, 4, 3)).toBe(
      "One person's search, not a rule. Only applications with exact dates are counted, so this shows 1 of the 5 applications I gave up on with no reply."
    )
    expect(caption(0, 2, 1)).toBe(
      "One person's search, not a rule. Only applications with exact dates are counted, so this shows 1 of the 3 applications I gave up on with no reply."
    )
    expect(caption(1, 0, 0)).toBe(
      "One person's search, not a rule. Only applications with exact dates are counted."
    )
    expect(caption(0, 0, 1)).toBe(
      "One person's search, not a rule. Only applications with exact dates are counted."
    )
    expect(caption(0, 0, 0)).toBe("One person's search, not a rule.")
  })

  it("Then the caption no longer makes a claim about Engineering Manager jobs", () => {
    expect(wait(fixture()).caption).not.toMatch(/Engineering Manager|untested/)
  })

  // Ghosted counts the cards with no day count too, if their month ended 30 days before the week (7 Nov 2026).
  // The data set has the shape of the 72 applications: 10 given up on (5 with a day count, 5 without), and 2 in flight
  // past a month (1 with a day count, 1 without), with three recent ones in flight that do not count.
  const ghostSet = () => {
    const d = fixture()
    const given = d.applications.find(
      c => c.outcome === "closed" && c.days_to_first_reply === null
    )!
    const flight = d.applications.find(c => c.state === "live")!
    d.applications = d.applications.filter(
      c => !(c.days_to_first_reply === null && c.outcome !== "rejected")
    )
    let i = 0
    const add = (from: Application, patch: object) =>
      d.applications.push({
        ...from,
        id: `gh${i++}`.padEnd(8, "0"),
        days_to_first_reply: null,
        ...patch,
      } as Application)
    for (let n = 0; n < 5; n++)
      add(given, { applied_month: "2026-07", days_to_outcome: 95 })
    for (let n = 0; n < 5; n++)
      add(given, { applied_month: "2026-07", days_to_outcome: null })
    add(flight, { applied_month: "2026-09", no_reply_days: 40 })
    add(flight, { applied_month: "2026-08", no_reply_days: null })
    for (let n = 0; n < 3; n++)
      add(flight, { applied_month: "2026-10", no_reply_days: 12 })
    d.stats.no_reply_30_days = 12
    return { d, given, flight, add }
  }

  it("Then Ghosted counts the cards with no day count in the split, and says nothing about missing dates", () => {
    const { d } = ghostSet()
    expect(tile(d, "ghosted")).toMatchObject({
      value: "12",
      unit: "applications",
      note: "No reply for 30 days or more: I gave up on 10, and 2 are still in flight.",
    })
  })

  it("Then Ghosted falls back to the plain sentence while the stat does not match the cards", () => {
    const { d } = ghostSet()
    d.stats.no_reply_30_days = 7
    expect(tile(d, "ghosted")).toMatchObject({
      value: "7",
      note: "No reply for 30 days or more.",
    })
  })

  it("Then a card with no day count whose month is too recent is left out", () => {
    const { d, given, flight, add } = ghostSet()
    const before = tile(d, "ghosted")!.note
    add(given, { applied_month: "2026-10", days_to_outcome: null })
    add(flight, { applied_month: "2026-10", no_reply_days: null })
    expect(tile(d, "ghosted")!.note).toBe(before)
    // The last day of September is 33 days before the week starts, so September counts; October does not
    expect(daysSinceMonthEnd("2026-09", "2026-W45")).toBeGreaterThanOrEqual(30)
    expect(daysSinceMonthEnd("2026-10", "2026-W45")).toBeLessThan(30)
  })

  it("Then no sentence in the score says a card has no exact date", () => {
    const { d } = ghostSet()
    const s = score(d)
    const everything = JSON.stringify([s.tiles, s.line, s.key, s.replies])
    expect(everything).not.toMatch(/no exact date/i)
  })
})

describe("Given applications with no reply that are still in flight", () => {
  it("Then the no-reply group is judged on its finished cards, so waiting ones can't make it the biggest drop", () => {
    const d = consistent(x => {
      const live = x.applications.find(
        c => c.state === "live" && c.stage_reached === "applied"
      )!
      for (let i = 0; i < 20; i++)
        x.applications.push({
          ...live,
          id: `w${i}`.padEnd(8, "0"),
        } as Application)
    })
    d.stats.live = d.applications.filter(c => c.state === "live").length
    const f = flow(d)
    const none = f.nodes.find(x => x.id === "N")!
    // the label keeps the true count, the drop does not use it
    expect(none.v).toBeGreaterThan(20)
    expect(f.biggest).toBe("S1")
  })
})

// Wording changes of 7 Nov 2026
describe("Given the wording changes of 7 November", () => {
  const dup = (d: JobSearch, from: Application, patch: object, n: number) => {
    for (let i = 0; i < n; i++)
      d.applications.push({
        ...from,
        id: `x${Object.keys(patch).join("")}${d.applications.length}${i}`
          .slice(0, 8)
          .padEnd(8, "0"),
        ...patch,
      } as Application)
  }
  const gaveUpCard = (d: JobSearch) =>
    d.applications.find(
      c => c.outcome === "closed" && c.days_to_first_reply === null
    )!
  const sentenceText = (s: Sentence) => text(s)

  describe("Where each application stands", () => {
    it("puts the number after I gave up on, so the I never sits beside a digit", () => {
      const a = pipeline(fixture())
      expect(sentenceText(a.answer)).toBe(
        "5 of 16 are still in flight. 11 are over: 7 rejected, I gave up on 2, and 2 withdrawn."
      )
    })
    it("reads naturally with only rejections, with an accepted card, and with nothing over", () => {
      const only = fixture()
      only.applications = only.applications.filter(
        c => c.outcome === "rejected" || c.state === "live"
      )
      expect(sentenceText(pipeline(only).answer)).toMatch(
        /are over: 7 rejected\.$/
      )
      const acc = fixture()
      acc.applications.find(c => c.outcome === "withdrawn")!.outcome =
        "accepted"
      expect(sentenceText(pipeline(acc).answer)).toContain(
        "7 rejected, I gave up on 2, 1 withdrawn, and 1 accepted."
      )
    })
  })

  describe("Ghosted", () => {
    const ghost = (gave: number, flight: number) => {
      const d = fixture()
      d.applications = d.applications.filter(
        c => !(c.outcome === "closed" && c.days_to_first_reply === null)
      )
      const live = d.applications.find(c => c.state === "live")!
      const given = fixture().applications.find(
        c => c.outcome === "closed" && c.days_to_first_reply === null
      )!
      live.no_reply_days = null
      dup(d, given, {}, gave)
      dup(d, live, { no_reply_days: 40, days_to_first_reply: null }, flight)
      d.stats.no_reply_30_days = gave + flight
      return score(d).tiles.find(t => t.key === "ghosted")!.note
    }
    it("says I gave up on, then the number, then what is in flight", () => {
      expect(ghost(6, 1)).toMatch(
        /^No reply for 30 days or more: I gave up on 6, and 1 is still in flight\./
      )
      expect(ghost(1, 3)).toMatch(
        /: I gave up on 1, and 3 are still in flight\./
      )
    })
    it("leaves out a part that is zero", () => {
      expect(ghost(2, 0)).toMatch(/: I gave up on 2\./)
      expect(ghost(0, 2)).toMatch(/: 2 are still in flight\./)
    })
  })

  describe("The score line under the tiles", () => {
    it("says a standard rejection counts and automatic emails don't", () => {
      expect(score(fixture()).replies).toBe(
        '11 of the 16 got a reply, even if it was a standard rejection. Automatic "we got your application" emails don\'t count.'
      )
    })
  })

  describe("Moved forward", () => {
    it("is the flow node's label, and Kept talking is nowhere in the chart's sentences", () => {
      const f = flow(fixture())
      expect(f.nodes.find(x => x.id === "P")!.label).toBe("Moved forward")
      expect(JSON.stringify([f, replies(fixture())])).not.toMatch(
        /kept talking/i
      )
    })
    it("is shown once in the reply chart's rows", () => {
      const rows = replies(fixture()).rows
      expect(rows[1].label).toBe("Moved forward")
      expect(rows[1].sub).toBe("")
    })
    it("says None moved forward when nothing did", () => {
      const d = consistent(x => {
        x.applications = x.applications.filter(
          c => c.stage_reached === "applied"
        )
      })
      d.stats.human_replies = d.applications.filter(
        c => c.days_to_first_reply !== null
      ).length
      expect(replies(d).caption).toContain(
        "None moved forward, so this is a first look, not a rule."
      )
      expect(replies(d).caption).not.toMatch(/Only 0/)
    })
    it("says Only 1 moved forward in the singular too", () => {
      const d = consistent(x => {
        const keep = x.applications.find(c => c.stage_reached !== "applied")!
        x.applications = [
          keep,
          ...x.applications.filter(c => c.stage_reached === "applied"),
        ]
      })
      d.stats.human_replies = 6
      expect(replies(d).caption).toContain(
        "Only 1 moved forward, so this is a first look, not a rule."
      )
    })
  })

  describe("Heard nothing", () => {
    const early = () => {
      const d = consistent(x => {
        let i = 0
        const days = [1, 2, 3, 4, 5, 6, 8, 12, 20, 26]
        x.applications.forEach(c => {
          c.days_to_first_reply =
            c.days_to_first_reply === null ? null : (days[i++] ?? null)
        })
      })
      return d
    }
    it("closes the tracked sentence with A month would have told me the same", () => {
      expect(text(wait(early()).meaning)).toContain(
        "before admitting they were lost in space. A month would have told me the same."
      )
      expect(text(wait(early()).meaning)).not.toContain("copy me")
    })
    it("drops it when a first reply came after a month, as it does A month of silence has", () => {
      const d = early()
      const late = d.applications.find(c => c.days_to_first_reply === 26)!
      late.days_to_first_reply = 31
      const m = text(wait(d).meaning)
      expect(m).not.toContain("A month would have told me the same")
      expect(m).not.toContain("A month of silence has")
      expect(m).toContain("lost in space.")
    })
    it("counts the given-up cards that are drawn against all of them", () => {
      const d = early()
      dup(d, gaveUpCard(d), { days_to_outcome: null }, 4)
      expect(wait(d).caption).toBe(
        "One person's search, not a rule. Only applications with exact dates are counted, so this shows 1 of the 5 applications I gave up on with no reply."
      )
    })
    it("says application in the singular when only one was given up on", () => {
      const d = early()
      d.applications = d.applications.filter(
        c => !(c.outcome === "closed" && c.days_to_first_reply === null)
      )
      dup(
        d,
        fixture().applications.find(
          c => c.outcome === "closed" && c.days_to_first_reply === null
        )!,
        { days_to_outcome: null },
        1
      )
      expect(wait(d).caption).toContain(
        "so this shows 0 of the 1 application I gave up on with no reply."
      )
    })
  })

  // Guardrail: the capital I next to a number reads as 1 ("6 I gave up on" reads as 61)
  describe("Every sentence the page writes for itself", () => {
    const flat = (o: unknown): string[] => {
      if (typeof o === "string") return [o]
      if (Array.isArray(o)) {
        const parts = o.every(
          p => typeof p === "string" || (p && typeof p === "object" && "n" in p)
        )
        return parts && o.length
          ? [text(o as Sentence)]
          : o.flatMap(x => flat(x))
      }
      if (o && typeof o === "object") return Object.values(o).flatMap(flat)
      return []
    }
    const shapes: [string, () => JobSearch][] = [
      ["the fixture", fixture],
      [
        "the fixture with accepted, withdrawn and undated cards",
        () => {
          const d = fixture()
          dup(d, gaveUpCard(d), { days_to_outcome: null }, 4)
          dup(d, gaveUpCard(d), {}, 5)
          dup(
            d,
            d.applications.find(c => c.outcome === "withdrawn")!,
            {},
            2
          )
          dup(
            d,
            d.applications.find(c => c.state === "live")!,
            { no_reply_days: null },
            3
          )
          d.applications.find(c => c.outcome === "withdrawn")!.outcome =
            "accepted"
          d.stats.no_reply_30_days = 5
          return d
        },
      ],
      [
        "a data set where one application was given up on",
        () => {
          const d = fixture()
          d.applications = d.applications.filter(
            c => !(c.outcome === "closed" && c.days_to_first_reply === null)
          )
          dup(
            d,
            fixture().applications.find(
              c => c.outcome === "closed" && c.days_to_first_reply === null
            )!,
            { days_to_outcome: null },
            1
          )
          return d
        },
      ],
      [
        "the data file in the repo",
        () =>
          parseJobSearch(
            fs.readFileSync(
              path.join(process.cwd(), "src/data/job-search.json"),
              "utf-8"
            )
          ),
      ],
    ]
    it.each(shapes)("never puts I straight after a number: %s", (_, make) => {
      const d = make()
      const all = [score(d), pipeline(d), flow(d), wait(d), replies(d)].flatMap(
        flat
      )
      expect(all.length).toBeGreaterThan(20)
      for (const s of all) expect(s, s).not.toMatch(/\d I /)
    })
  })
})

// Picks of 7 Nov 2026
describe("Given the picks of 7 November", () => {
  it("Then nobody getting further says None of the applications got further, not only 0", () => {
    const d = consistent(x =>
      x.applications.forEach(c => {
        ;(c as { stage_reached: string }).stage_reached = "applied"
        if (c.state === "closed")
          (c as { outcome: string }).outcome = "rejected"
      })
    )
    expect(text(flow(d).answer)).toBe("None of the 16 got further.")
    expect(text(flow(d).answer)).not.toMatch(/only 0|Most stop/)
  })
  it("Then the Most stop sentence stays while some did get further", () => {
    const d = consistent(x =>
      x.applications.forEach(
        c =>
          c.state === "closed" &&
          c.stage_reached !== "offer" &&
          ((c as { stage_reached: string }).stage_reached = "applied")
      )
    )
    expect(text(flow(d).answer)).toMatch(
      /^Most stop at the application: only [1-9]/
    )
  })
})

describe("Given the full count", () => {
  const o = FULL_COUNT_OFFSETS
  const noun = (n: number, one: string, many: string) =>
    `${n} ${n === 1 ? one : many}`
  const expected = (d: JobSearch) =>
    `Counting everything in my records: ${d.stats.applications + o.applications} applications, ` +
    `${d.stats.reached_interview + o.reached_interview} reached an interview or further, ` +
    `${noun(d.stats.final_rounds + o.final_rounds, "final round", "final rounds")} and ` +
    `${noun(d.stats.offers + o.offers, "offer", "offers")}.`

  it("Then each figure is the data's own total plus its fixed offset", () => {
    expect(text(fullCount(fixture()))).toBe(expected(fixture()))
  })

  it("Then the figures follow the data when the cards change", () => {
    const d = consistent(x => {
      x.applications = x.applications.slice(0, 4)
      x.applications.forEach(c => (c.stage_reached = "applied"))
    })
    expect(text(fullCount(d))).toBe(expected(d))
    expect(text(fullCount(d))).toContain(
      `${4 + o.applications} applications, ${o.reached_interview} reached`
    )
  })

  it("Then it says nothing while the board has no applications", () => {
    const d = consistent(x => (x.applications = []))
    expect(fullCount(d)).toEqual([])
  })

  it("Then the offsets are whole numbers that are never negative", () => {
    for (const v of Object.values(o)) {
      expect(Number.isInteger(v)).toBe(true)
      expect(v).toBeGreaterThanOrEqual(0)
    }
  })

  it("Then the real data file shows no offer card and no offer in its stats, or a person must decide the offsets first", () => {
    // The offsets include one offer that is kept off the board. If the board ever shows an offer, that one would be
    // counted twice, and the board's final rounds would also count it. Change the offsets only after a person decides.
    const real = parseJobSearch(
      fs.readFileSync(
        path.join(process.cwd(), "src/data/job-search.json"),
        "utf-8"
      )
    )
    expect(real.stats.offers).toBe(0)
    expect(real.applications.filter(c => c.stage_reached === "offer")).toEqual(
      []
    )
    expect(real.applications.filter(c => c.outcome === "accepted")).toEqual([])
  })
})
