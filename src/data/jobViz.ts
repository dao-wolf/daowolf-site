// What the job tracker's visuals say, worked out at build time from the data file. Each visual has a question, an
// answer and what it means. A sentence only states a finding while the numbers still support it; otherwise a
// neutral sentence takes its place. Totals that also appear in `stats` are checked first: a difference fails the
// build. A null reply or decision time is left out, never counted as zero or as "no reply".
import {
  STAGES,
  monthLabel,
  type Application,
  type JobSearch,
} from "./jobSearch"

/** A sentence is plain text, or a number the page shows in the warm accent. */
export type Part = string | { n: string }
export type Sentence = Part[]

export const MIN_REPLIES = 8 // below this, "heard nothing" says it is too early to tell
/** The two groups' middle values may differ by this many days and still read as "the same" (reply section guard). */
export const SAME_WITHIN_DAYS = 2
/** The reply section needs at least this many replies that moved forward before it says anything about them. */
export const MIN_MOVED_FORWARD = 5
/** A card given up on counts as "3 months or more" only from this many days. */
export const THREE_MONTHS = 90
const stages = Object.keys(STAGES)
const plural = (k: number, w: string, many = `${w}s`) =>
  `${k} ${k === 1 ? w : many}`
// "10 in 10" only when it really is all of them: 95 to 99 percent reads "9 in 10"
const WORDS = [
  "none",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
]
// Small counts read as words in a sentence ("six of them"); larger ones stay digits
const word = (k: number) => WORDS[k] ?? `${k}`
const known = (xs: (number | null)[]) =>
  xs.filter((x): x is number => x !== null)

export function median(xs: number[]): number | null {
  const s = [...xs].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length === 0
    ? null
    : s.length % 2
      ? s[mid]
      : (s[mid - 1] + s[mid]) / 2
}

const reached = (apps: Application[], stage: string) =>
  apps.filter(c => stages.indexOf(c.stage_reached) >= stages.indexOf(stage))
    .length
const replyDays = (apps: Application[]) =>
  known(apps.map(c => c.days_to_first_reply)).sort((a, b) => a - b)

/** Totals that appear both in stats and in the cards must agree. Replies can't be rebuilt from cards, so they come from stats. */
export function checkTotals({ applications: apps, stats }: JobSearch) {
  const days = replyDays(apps)
  const got: Record<string, number | null> = {
    applications: apps.length,
    reached_interview: reached(apps, "interview"),
    final_rounds: reached(apps, "final"),
    offers: reached(apps, "offer"),
    median_days_to_first_reply: median(days),
    median_based_on: days.length,
  }
  const bad = Object.keys(got).filter(
    k => got[k] !== stats[k as keyof typeof stats]
  )
  if (bad.length)
    throw new Error(
      `job-search.json: stats disagree with the cards on ${bad.join(", ")}`
    )
  // Numbers the page divides by or compares must be possible: replies can't be fewer than the exact reply times, or
  // than the applications that got further, and live in stats is the number of live cards
  const live = apps.filter(c => c.state === "live").length
  const past = reached(apps, "screening")
  const noAtFirst = apps.filter(
    c => c.outcome === "rejected" && c.stage_reached === "applied"
  ).length
  const r = stats.human_replies
  const impossible = [
    stats.live !== live && "live",
    (r < days.length || r > apps.length) &&
      "human_replies (more than applications or fewer than the exact reply times)",
    (r < past || r < noAtFirst) &&
      "human_replies (fewer than the applications that got further or were rejected at the first stage)",
  ].filter(Boolean)
  if (impossible.length)
    throw new Error(
      `job-search.json: stats are impossible for the cards on ${impossible.join(", ")}`
    )
}

/**
 * Applications that are counted in the full total but are not shown as cards: how many there are, how many of them
 * reached an interview or further, how many reached a final round, and how many are an offer. Set by hand, and every
 * one of them is finished, so none can move. The offer is kept off the board: if the data ever shows an offer card, a
 * person must decide these numbers first (a test fails until then), because that card would be counted twice.
 */
export const FULL_COUNT_OFFSETS = {
  applications: 9,
  reached_interview: 4,
  final_rounds: 0,
  offers: 1,
} as const

/**
 * The full count, one sentence: the board's totals (the same four that checkTotals checks) plus the offsets above.
 * Every figure is worked out here, never typed. It says nothing while the board has no applications.
 */
export function fullCount({ applications: apps }: JobSearch): Sentence {
  if (apps.length === 0) return []
  const o = FULL_COUNT_OFFSETS
  const total = (board: number, offset: number) => ({ n: `${board + offset}` })
  const finalRounds = reached(apps, "final") + o.final_rounds
  const offers = reached(apps, "offer") + o.offers
  return [
    "Counting everything in my records: ",
    total(apps.length, o.applications),
    " applications, ",
    total(reached(apps, "interview"), o.reached_interview),
    " reached an interview or further, ",
    { n: `${finalRounds}` },
    ` final ${finalRounds === 1 ? "round" : "rounds"} and `,
    { n: `${offers}` },
    ` ${offers === 1 ? "offer" : "offers"}.`,
  ]
}

export type Tile = {
  key: string
  label: string
  emoji: string
  value: string
  unit: string
  note: string
}
export type KeyKind = "rejected" | "flight" | "lost" | "withdrawn" | "accepted"

const DAY = 86_400_000
/**
 * Whole days from the last day of the month an application went in to the first day of the data's week
 * ("2026-W45" starts on Monday 2 Nov 2026). It dates a card that has no day counts of its own.
 */
export function daysSinceMonthEnd(month: string, week: string): number {
  const [y, m] = month.split("-").map(Number)
  const [wy, w] = week.split("-W").map(Number)
  const jan4 = Date.UTC(wy, 0, 4)
  const mondayOfWeek1 = jan4 - ((new Date(jan4).getUTCDay() + 6) % 7) * DAY
  const weekStart = mondayOfWeek1 + (w - 1) * 7 * DAY
  const monthEnd = Date.UTC(y, m, 0) // day 0 of the next month is the last day of this one
  return Math.round((weekStart - monthEnd) / DAY)
}
const stageRank = (stage: string) => stages.indexOf(stage)
const wentThroughInterview = (c: Application) =>
  stageRank(c.stage_reached) >= stageRank("interview")

/**
 * The score: one line, a bar with a cell per application, a key, four tiles and the definition of a reply. Every
 * number is worked out here. A claim that is not always true (an interview, three months) is made only while the
 * cards support it; otherwise a plainer sentence takes its place.
 */
export function score({ applications: apps, stats, updated_week }: JobSearch) {
  const n = apps.length
  const rejected = apps.filter(c => c.outcome === "rejected")
  const inFlight = apps.filter(c => c.state === "live")
  const gaveUp = apps.filter(c => c.outcome === "closed")
  const withdrawn = apps.filter(c => c.outcome === "withdrawn")
  const accepted = apps.filter(c => c.outcome === "accepted")
  // The month of the earliest application, as the old tile said it
  const first = apps.map(c => c.applied_month).sort()[0]
  const line: Sentence =
    n === 0
      ? ["No applications yet."]
      : [
          { n: `${n}` },
          ` ${n === 1 ? "application" : "applications"} sent since ${monthLabel(first)}.`,
        ]

  // "3 months or more" only when every card I gave up on really waited that long with no reply. A card with no day
  // count counts if its month ended at least 90 days before this week began.
  const threeMonths = gaveUp.every(
    c =>
      c.days_to_first_reply === null &&
      (c.days_to_outcome !== null
        ? c.days_to_outcome >= THREE_MONTHS
        : daysSinceMonthEnd(c.applied_month, updated_week) >= THREE_MONTHS)
  )
  const groups: {
    kind: KeyKind
    emoji: string
    cards: Application[]
    text: string
  }[] = [
    {
      kind: "rejected",
      emoji: "💨",
      cards: rejected,
      text: "fizzled (rejected)",
    },
    {
      kind: "flight",
      emoji: "🚀",
      cards: inFlight,
      text: "still in flight (no final answer yet)",
    },
    {
      kind: "lost",
      emoji: "🛰️",
      cards: gaveUp,
      text: `lost in space (they went quiet${threeMonths ? " for 3 months or more" : ""}, so I gave up)`,
    },
    {
      kind: "withdrawn",
      emoji: "🚪",
      cards: withdrawn,
      text: "withdrawn (I pulled out)",
    },
    { kind: "accepted", emoji: "🎉", cards: accepted, text: "accepted" },
  ]
  const key = groups
    .filter(g => g.cards.length > 0)
    .map(g => ({
      kind: g.kind,
      emoji: g.emoji,
      n: g.cards.length,
      text: g.text,
    }))
  // One cell per application, in key order
  const cells = key.flatMap(k => Array.from({ length: k.n }, () => k.kind))

  const tiles: Tile[] = []
  // Fastest rejection: hours from the stats when they are given, otherwise whole days from the cards
  const rejDays = known(rejected.map(c => c.days_to_outcome))
  const hours = stats.fastest_rejection_hours
  if (hours !== undefined)
    tiles.push({
      key: "fastest-rejection",
      label: "Fastest rejection",
      emoji: "🏎️",
      value: `${hours}`,
      unit: hours === 1 ? "hour" : "hours",
      note: 'From "application received" to "no thanks". Nobody can say hiring is always slow.',
    })
  else if (rejDays.length) {
    const quickest = Math.min(...rejDays)
    tiles.push({
      key: "fastest-rejection",
      label: "Fastest rejection",
      emoji: "🏎️",
      value: `${quickest}`,
      unit: quickest === 1 ? "day" : "days",
      note: 'From "application received" to "no thanks". Nobody can say hiring is always slow.',
    })
  }
  // Slowest reply: the note says it led to an interview only if the slowest reply's card(s) got that far
  const firstReplies = replyDays(apps)
  if (firstReplies.length) {
    const slowest = firstReplies[firstReplies.length - 1]
    const slowCards = apps.filter(c => c.days_to_first_reply === slowest)
    tiles.push({
      key: "slowest-reply",
      label: "Slowest first reply",
      emoji: "🐌",
      value: `${slowest}`,
      unit: slowest === 1 ? "day" : "days",
      note: slowCards.every(wentThroughInterview)
        ? "It led to an interview, so a slow reply isn't always bad news."
        : "The longest I waited for a first reply.",
    })
  }
  // Slowest rejection: from applying to turned down, with how far that application got
  const slowRej = known(rejected.map(c => c.days_to_outcome))
  if (slowRej.length) {
    const longest = Math.max(...slowRej)
    const deepest = Math.max(
      ...rejected
        .filter(c => c.days_to_outcome === longest)
        .map(c => stageRank(c.stage_reached))
    )
    const via =
      deepest >= stageRank("final")
        ? ", via a final round"
        : deepest === stageRank("interview")
          ? ", via an interview"
          : deepest === stageRank("screening")
            ? ", via screening"
            : ""
    tiles.push({
      key: "slowest-rejection",
      label: "Slowest rejection",
      emoji: "🛤️",
      value: `${longest}`,
      unit: longest === 1 ? "day" : "days",
      note: `From applying to turned down${via}. The long way round.`,
    })
  }
  // Ghosted: the count is from stats; the split is shown only while the cards add up to it
  // A card with no reply and no day count is dated by its month: it counts once the month ended 30 days or more
  // before the week began
  const silentFor30 = (days: number | null, month: string) =>
    days === null ? daysSinceMonthEnd(month, updated_week) >= 30 : days >= 30
  const ghostGaveUp = gaveUp.filter(
    c =>
      c.days_to_first_reply === null &&
      silentFor30(c.days_to_outcome, c.applied_month)
  ).length
  const ghostFlight = inFlight.filter(
    c =>
      c.days_to_first_reply === null &&
      silentFor30(c.no_reply_days, c.applied_month)
  ).length
  const ghosted = stats.no_reply_30_days
  // The number goes after "I gave up on": a capital I beside a digit reads as 1 ("6 I gave up on" as 61)
  const ghostSplit = [
    ghostGaveUp > 0 ? `I gave up on ${ghostGaveUp}` : "",
    ghostFlight > 0
      ? `${ghostFlight} ${ghostFlight === 1 ? "is" : "are"} still in flight`
      : "",
  ]
    .filter(Boolean)
    .join(", and ")
  tiles.push({
    key: "ghosted",
    label: "Ghosted",
    emoji: "👻",
    value: `${ghosted}`,
    unit: ghosted === 1 ? "application" : "applications",
    note:
      ghostGaveUp + ghostFlight === ghosted && ghosted > 0
        ? `No reply for 30 days or more: ${ghostSplit}.`
        : "No reply for 30 days or more.",
  })

  return {
    line,
    key,
    cells,
    tiles,
    replies:
      n === 0
        ? null
        : `${stats.human_replies} of the ${n} got a reply, even if it was a standard rejection. Automatic "we got your application" emails don't count.`,
  }
}

export function pipeline({ applications: apps }: JobSearch) {
  // In flight first, then the newest month
  const ordered = [...apps].sort(
    (a, b) =>
      Number(b.state === "live") - Number(a.state === "live") ||
      b.applied_month.localeCompare(a.applied_month)
  )
  const live = apps.filter(c => c.state === "live").length
  const waiting = apps.filter(
    c =>
      c.state === "live" &&
      c.stage_reached === "applied" &&
      c.days_to_first_reply === null
  ).length
  const meaning: Sentence = []
  if (live === 0) meaning.push("No application is in flight right now.")
  else {
    const mostly = waiting / live > 0.5
    const of = { n: `${waiting} of the ${live}` }
    meaning.push(
      ...(mostly
        ? ["Most are waiting to hear anything at all: ", of, " in flight."]
        : [
            of,
            ` in flight ${live === 1 ? "is" : "are"} waiting to hear anything at all.`,
          ])
    )
  }
  const over = apps.length - live
  const count = (o: string) => apps.filter(c => c.outcome === o).length
  // How the ones that are over ended. The number goes after "I gave up on" (a capital I beside a digit reads as 1);
  // two or more items are joined with a comma and "and" before the last
  const ended = [
    `${count("rejected")} rejected`,
    count("closed") > 0 ? `I gave up on ${count("closed")}` : "",
    count("withdrawn") > 0 ? `${count("withdrawn")} withdrawn` : "",
    count("accepted") > 0 ? `${count("accepted")} accepted` : "",
  ].filter(Boolean)
  const split =
    over === 0
      ? ""
      : `: ${ended.length > 1 ? `${ended.slice(0, -1).join(", ")}, and ${ended.at(-1)}` : ended[0]}`
  return {
    columns: stages.map(k => {
      const cards = ordered.filter(c => c.stage_reached === k)
      return {
        key: k,
        label:
          k === "applied"
            ? "No further than applying"
            : STAGES[k as keyof typeof STAGES],
        cards,
        live: cards.filter(c => c.state === "live").length,
        closed: cards.filter(c => c.state === "closed").length,
      }
    }),
    answer: (apps.length === 0
      ? ["No applications yet."]
      : [
          { n: `${live} of ${apps.length}` },
          ` ${live === 1 ? "is" : "are"} still in flight. ${over} ${over === 1 ? "is" : "are"} over${split}.`,
        ]) as Sentence,
    meaning,
  }
}

/** Where applications can stop, and how that is said: a side node's label must be true of every card it counts. */
const WHERE = {
  applied: "the application stage",
  screening: "screening",
  interview: "interview",
  final: "final round",
} as const
/** How many of a side node's cards may be live: at least `min`, at most `max`. */
type LiveRange = { min: number; max: number }
export type FlowKind = "go" | "stop" | "still"

/**
 * The cards stopping at the application stage are the replies that went no further, and a reply can't be
 * rebuilt from the cards (a rejection is one, but it may have no date). So count the live cards that surely replied,
 * and the replies whose card is not known: those could be live or ended.
 */
function liveAtApplied(apps: Application[], v: number): LiveRange {
  const here = apps.filter(c => c.stage_reached === "applied")
  const replied = (c: Application) =>
    c.outcome === "rejected" || c.days_to_first_reply !== null
  const count = (live: boolean, sure: boolean) =>
    here.filter(c => (c.state === "live") === live && replied(c) === sure)
      .length
  const unknown = Math.max(0, v - count(true, true) - count(false, true))
  return {
    min: Math.min(
      v,
      count(true, true) + Math.max(0, unknown - count(false, false))
    ),
    max: Math.min(v, count(true, true) + Math.min(unknown, count(true, false))),
  }
}

export function flow({ applications: apps, stats }: JobSearch) {
  const n = apps.length,
    replied = stats.human_replies
  const past = reached(apps, "screening"),
    interview = reached(apps, "interview"),
    final = reached(apps, "final"),
    offer = reached(apps, "offer")
  const up = (v: number) => Math.max(0, v)
  const ended = apps.filter(c => c.state === "closed")
  const hard =
    ended.length > 0 &&
    ended.filter(c => c.stage_reached !== "applied").length / ended.length < 0.5
  const answer: Sentence =
    n === 0
      ? ["No applications yet."]
      : hard && past === 0
        ? ["None of the ", { n: `${n}` }, " got further."]
        : hard
          ? [
              "Most stop at the application: only ",
              { n: `${past} of ${n}` },
              " got further.",
            ]
          : [{ n: `${past} of ${n}` }, " got further."]
  const meaning: Sentence =
    past === 0
      ? ["Nothing has got past the application stage yet."]
      : [
          ...(hard ? ["Getting in the door was the hard part. "] : []),
          "Of the ",
          { n: `${past}` },
          " that got in, ",
          ...(interview === 0
            ? ["none has reached an interview yet."]
            : [{ n: `${interview}` }, " reached an interview."]),
        ]
  // `counted` is what the biggest drop is judged on: the applications not known to be live
  const mk = (
    id: string,
    label: string,
    col: number,
    v: number,
    kind: FlowKind = "go",
    counted = v
  ) => ({ id, label, col, v, kind, counted })
  // At the interview and the final round, "Stopped at" becomes "Rejected after" only when every card that ended
  // there was a rejection: a card I gave up on or withdrew is not a rejection, so those keep "Stopped at"
  const rejectedAfter = (stage: keyof typeof WHERE) => {
    const cards = apps.filter(c => c.stage_reached === stage)
    return (
      (stage === "interview" || stage === "final") &&
      cards.length > 0 &&
      cards.every(c => c.outcome === "rejected")
    )
  }
  // A side node says "Stopped at", "Still at", or both when its cards are a mix of ended and live
  const side = (
    id: string,
    stage: keyof typeof WHERE,
    col: number,
    v: number,
    live: LiveRange
  ) => {
    const still = v > 0 && live.min === v
    const label = still
      ? "Still at"
      : live.max === 0
        ? "Stopped at"
        : "Stopped or still at"
    // The first stop is the replies that went no further: those that ended were rejected in the first reply
    const text =
      stage === "applied"
        ? still
          ? `Still at ${WHERE[stage]}`
          : live.max === 0
            ? "Rejected in the 1st reply"
            : `Rejected in the 1st reply, or still at ${WHERE[stage]}`
        : label === "Stopped at" && rejectedAfter(stage)
          ? `Rejected after ${WHERE[stage]}`
          : `${label} ${WHERE[stage]}`
    return mk(id, text, col, v, still ? "still" : "stop", v - live.min)
  }
  const liveAt = (stage: string): LiveRange => {
    const k = apps.filter(
      c => c.stage_reached === stage && c.state === "live"
    ).length
    return { min: k, max: k }
  }
  const stopped = up(replied - past)
  const waiting = apps.filter(
    c => c.state === "live" && c.days_to_first_reply === null
  ).length
  const nodes = [
    mk("A", "Applied", 0, n),
    mk("R", "Replied", 1, replied),
    // The biggest drop doesn't count the ones still waiting: they haven't dropped out yet
    mk(
      "N",
      "No reply yet, or I gave up",
      1,
      up(n - replied),
      "stop",
      up(n - replied - waiting)
    ),
    mk("P", "Moved forward", 2, past),
    side("S1", "applied", 2, stopped, liveAtApplied(apps, stopped)),
    mk("I", "Reached interview", 3, interview),
    side("S2", "screening", 3, up(past - interview), liveAt("screening")),
    mk("F", "Final round", 4, final),
    side("S3", "interview", 4, up(interview - final), liveAt("interview")),
    mk("O", "Offer", 5, offer),
    side("S4", "final", 5, up(final - offer), liveAt("final")),
  ]
  const biggest = nodes
    .filter(x => x.kind === "stop" && x.counted > 0)
    .reduce<(typeof nodes)[number] | null>(
      (a, b) => (a && a.counted >= b.counted ? a : b),
      null
    )
  return {
    n,
    nodes,
    biggest: biggest?.id ?? null,
    answer,
    meaning,
    links: [
      ["A", "R"],
      ["A", "N"],
      ["R", "P"],
      ["R", "S1"],
      ["P", "I"],
      ["P", "S2"],
      ["I", "F"],
      ["I", "S3"],
      ["F", "O"],
      ["F", "S4"],
    ],
    live: apps.filter(c => c.state === "live").length,
  }
}

const days_ = (k: number) => `${k} ${k === 1 ? "day" : "days"}`
const WAITS: Record<number, { label: string; at: string }> = {
  7: { label: "7 days", at: "a week" },
  14: { label: "2 weeks", at: "two weeks" },
}

/** The applications still without a first reply after `n` days: who got one later, who is in flight, who I gave up on. */
function silentAfter(apps: Application[], n: number) {
  const later = apps.filter(
    c => c.days_to_first_reply !== null && c.days_to_first_reply > n
  )
  const flight = apps.filter(
    c =>
      c.state === "live" &&
      c.days_to_first_reply === null &&
      (c.no_reply_days ?? 0) > n
  )
  const gaveUp = apps.filter(
    c =>
      c.state === "closed" &&
      c.days_to_first_reply === null &&
      (c.days_to_outcome ?? 0) > n
  )
  return {
    later: later.length,
    flight: flight.length,
    gaveUp: gaveUp.length,
    total: later.length + flight.length + gaveUp.length,
    silent: [...flight, ...gaveUp],
  }
}

/** Heard nothing. Is it over? Three rows, each a count of the applications with no reply after that many days. */
export function wait({ applications: apps }: JobSearch) {
  const days = replyDays(apps),
    R = days.length,
    last = R ? days[R - 1] : 0
  const enough = R >= MIN_REPLIES
  // Rows at a week and two weeks (when a reply came later than that), then the last reply seen
  const marks = [7, 14].filter(d => d < last).concat(R ? [last] : [])
  const rows = marks.map(d => {
    const s = silentAfter(apps, d)
    const isLast = d === last
    return {
      d,
      // The last mark is the day of the slowest first reply, and its row says so
      label: isLast
        ? `No reply after ${days_(d)}, my slowest first reply`
        : `No reply after ${WAITS[d].label}`,
      ...s,
    }
  })
  const row = rows[rows.length - 2] // the longest mark before the last reply: two weeks, or a week
  const lastRow = rows[rows.length - 1]
  // Only the ones in the bars: a card with no day count isn't drawn there, so it isn't counted here
  const gaveUp = apps.filter(
    c =>
      c.outcome === "closed" &&
      c.days_to_first_reply === null &&
      c.days_to_outcome !== null
  )
  // Three months only when every one of them waited that long
  const threeMonths = gaveUp.every(
    c => c.days_to_outcome !== null && c.days_to_outcome >= THREE_MONTHS
  )
  const answer: Sentence = !enough
    ? ["Too few first replies with exact dates to say how long to wait yet."]
    : !row
      ? [{ n: `After ${days_(last)}` }, ", nothing has come back."]
      : [
          // A row before the last exists only because a reply came after it, so some did get one later
          `Not at ${WAITS[row.d].at}: `,
          { n: `${row.later} of the ${row.total}` },
          ` with no reply by then got one later. After ${days_(last)}, nothing has come back.`,
        ]
  const meaning: Sentence = !enough
    ? ["Keep applying while you wait."]
    : [
        ...(row
          ? [
              `${row.d === 14 ? "Two weeks" : "A week"} of silence didn't mean it was over. `,
            ]
          : []),
        // "A month of silence has, so far" holds only while no first reply came after a month
        ...(last < 30 ? ["A month of silence has, so far. "] : []),
        ...(gaveUp.length > 0
          ? [
              `I tracked ${word(gaveUp.length)} of them for ${threeMonths ? "3 months or more" : "a long time"} before admitting they were lost in space. ${last < 30 ? "A month would have told me the same. " : ""}`,
            ]
          : []),
        "And if you're waiting on replies too: hold tight.",
      ]
  // The caption: a standing line, then what the bars leave out. A card with no recorded date isn't drawn, so the
  // caption says only exact dates are counted, and how many of the ones I gave up on are shown.
  const silentGaveUp = apps.filter(
    c => c.outcome === "closed" && c.days_to_first_reply === null
  )
  const undated =
    apps.filter(c => c.outcome === "rejected" && c.days_to_first_reply === null)
      .length +
    silentGaveUp.filter(c => c.days_to_outcome === null).length +
    apps.filter(
      c =>
        c.state === "live" &&
        c.days_to_first_reply === null &&
        c.no_reply_days === null
    ).length
  const caption = [
    "One person's search, not a rule.",
    undated === 0
      ? ""
      : silentGaveUp.length > gaveUp.length
        ? `Only applications with exact dates are counted, so this shows ${gaveUp.length} of the ${silentGaveUp.length} ${silentGaveUp.length === 1 ? "application" : "applications"} I gave up on with no reply.`
        : "Only applications with exact dates are counted.",
  ]
    .filter(Boolean)
    .join(" ")
  return { R, last, days, enough, answer, meaning, rows, caption }
}

/** Is a fast reply a bad sign? Two groups, by the day of the first reply: rejected in the first reply, and moved forward. */
export function replies({ applications: apps, stats }: JobSearch) {
  const rejectedFirst = apps.filter(
    c => c.outcome === "rejected" && c.stage_reached === "applied"
  )
  const moved = apps.filter(c => stageRank(c.stage_reached) > 0)
  const dated = (cs: Application[]) =>
    known(cs.map(c => c.days_to_first_reply)).sort((a, b) => a - b)
  const rej = dated(rejectedFirst),
    fwd = dated(moved)
  const medRej = median(rej),
    medFwd = median(fwd)
  // "Within N days" is the larger of the two middle values, rounded up
  const cut =
    medRej === null || medFwd === null
      ? null
      : Math.ceil(Math.max(medRej, medFwd))
  const within = (xs: number[]) =>
    cut === null ? 0 : xs.filter(d => d <= cut).length
  // "Not in my search" needs both middle values within 2 days of each other and enough that moved forward
  const alike =
    medRej !== null &&
    medFwd !== null &&
    Math.abs(medRej - medFwd) <= SAME_WITHIN_DAYS &&
    moved.length >= MIN_MOVED_FORWARD
  const numbers: Part[] =
    cut === null
      ? []
      : [
          { n: `${within(rej)} of the ${rej.length}` },
          ` first-reply rejections with dates came within ${days_(cut)}`,
        ]
  const answer: Sentence =
    stats.human_replies === 0
      ? ["No replies yet."]
      : cut === null
        ? ["Too early to say: not enough replies with exact dates yet."]
        : alike
          ? [
              "Not in my search. Good news and bad news both turned up quickly: ",
              ...numbers,
              ", and so did ",
              { n: `${within(fwd)} of the ${fwd.length}` },
              " that moved forward.",
            ]
          : [
              "Too early to say. ",
              ...numbers,
              ", against ",
              { n: `${within(fwd)} of the ${fwd.length}` },
              " that moved forward.",
            ]
  const firstReplies = replyDays(apps)
  const slowest = firstReplies.length
    ? firstReplies[firstReplies.length - 1]
    : null
  const slowCards = apps.filter(
    c => slowest !== null && c.days_to_first_reply === slowest
  )
  const ledToInterview =
    slowCards.length > 0 && slowCards.every(wentThroughInterview)
  const meaning: Sentence =
    stats.human_replies === 0
      ? ["No replies yet."]
      : [
          ...(alike
            ? [
                "A fast rejection says very little, so don't take it personally. ",
              ]
            : []),
          "For me, any reply is good, even a rejection, because at least I know the outcome.",
          ...(slowest === null
            ? []
            : [
                ledToInterview
                  ? ` And my slowest first reply, after ${days_(slowest)}, led to an interview.`
                  : ` And my slowest first reply came after ${days_(slowest)}.`,
              ]),
        ]
  const noDate = rejectedFirst.length - rej.length
  const caption =
    stats.human_replies === 0
      ? ""
      : [
          `For ${rejectedFirst.length} of the ${stats.human_replies} replies, the first reply was the rejection.`,
          noDate > 0
            ? `${noDate} of those ${noDate === 1 ? "has no recorded date, so it isn't" : "have no recorded date, so they aren't"} shown.`
            : "",
          moved.length === 0
            ? "None moved forward, so this is a first look, not a rule."
            : `Only ${moved.length} moved forward, so this is a first look, not a rule.`,
        ]
          .filter(Boolean)
          .join(" ")
  const maxDay = Math.max(0, ...rej, ...fwd)
  return {
    rows: [
      {
        key: "rejected",
        label: "Rejected in the 1st reply",
        sub: `${rej.length} with dates`,
        days: rej,
      },
      { key: "moved", label: "Moved forward", sub: "", days: fwd },
    ].map(r => ({
      ...r,
      mark:
        cut === null
          ? null
          : `${within(r.days)} of ${r.days.length} within ${days_(cut)}`,
    })),
    cut,
    max: Math.max(10, Math.ceil(maxDay / 5) * 5),
    answer,
    meaning,
    caption,
  }
}
