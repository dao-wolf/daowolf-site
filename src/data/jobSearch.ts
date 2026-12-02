// The job search data file (src/data/job-search.json): the data contract, versions 2 and 3. Version 3 adds only
// stats.fastest_rejection_hours; both are accepted for now, and this will narrow to 3 once version 3 data is live.
// This schema enforces its rules 1 to 5 and fails the build otherwise (the Career exporter checks rule 6). Rule 1:
// any other key fails (.strict()), and there is no company field. The rest words the data for the page.
import { z } from "astro/zod"
import { existsSync, readFileSync } from "node:fs"

// Rule 2: months from 2026-07 and ISO weeks from 2026-W27, nothing finer.
// prettier-ignore
const month = z.string().regex(/^(2026-(0[7-9]|1[0-2])|20(2[7-9]|[3-9][0-9])-(0[1-9]|1[0-2]))$/)
// prettier-ignore
const week = z.string().regex(/^(2026-W(2[7-9]|[34][0-9]|5[0-3])|20(2[7-9]|[3-9][0-9])-W(0[1-9]|[1-4][0-9]|5[0-3]))$/)
const days = z.number().int().min(0).max(1000).nullable()
const count = z.number().int().min(0)
const strict = <T extends z.ZodRawShape>(shape: T) => z.object(shape).strict()
const keys = <T extends object>(o: T) => Object.keys(o) as [keyof T & string]

// prettier-ignore
export const INDUSTRIES = {
  "financial-services": "Financial services", "business-software": "Business software",
  "data-ai-and-developer-tools": "Data, AI and developer tools", "consumer-retail-and-marketplaces": "Consumer, retail and marketplaces",
  education: "Education", "public-sector-health-and-non-profit": "Public sector, health and non-profit",
  "energy-and-industry": "Energy and industry", "consultancy-and-agencies": "Consultancy and agencies", undisclosed: "Not known",
} as const
// prettier-ignore
export const STAGES = { applied: "Applied", screening: "Screening", interview: "Interview", final: "Final round", offer: "Offer" } as const
// prettier-ignore
const OUTCOMES = { rejected: "Rejected", withdrawn: "Withdrawn", accepted: "Accepted", closed: "Closed" } as const

// Rule 3: free text only in a card's title (letters, digits, spaces and , & / ' — no dash, bracket or digit-led part)
// and story, and in a note's title and body. Everything else is a closed list.
// prettier-ignore
const base = {
  id: z.string().regex(/^[a-z0-9]{8}$/),
  title: z.string().regex(/^[A-Za-z][A-Za-z0-9 ,&/']{0,59}$/),
  industry: z.enum(keys(INDUSTRIES)),
  level: z.enum(["engineering-manager", "senior-engineering-manager", "head-of", "director", "vp", "principal", "lead", "other"]),
  work_mode: z.enum(["remote", "hybrid", "onsite", "unknown"]),
  applied_month: month,
  stage_reached: z.enum(keys(STAGES)),
  days_to_first_reply: days,
}

// Rule 4: a live card has outcome live, no days_to_outcome and no story; a closed one has another outcome and
// no no_reply_days.
const liveCard = strict({
  ...base,
  state: z.literal("live"),
  outcome: z.literal("live"),
  days_to_outcome: z.null(),
  no_reply_days: days,
  story: z.null(),
})
const closedCard = strict({
  ...base,
  state: z.literal("closed"),
  outcome: z.enum(keys(OUTCOMES)),
  days_to_outcome: days,
  no_reply_days: z.null(),
  story: z.string().min(1).max(1500).nullable(),
})

// prettier-ignore
const stats = strict({
  applications: count, human_replies: count, reached_interview: count, final_rounds: count, offers: count,
  live: count, no_reply_30_days: count, median_days_to_first_reply: z.number().min(0).nullable(), median_based_on: count,
  // Optional: the fastest rejection timed in hours, from the receipt email to the rejection. Without it the page shows whole days from the cards.
  fastest_rejection_hours: z.number().positive().optional(),
})
const note = strict({
  week,
  title: z.string().min(1).max(120),
  body: z.string().min(1).max(4000),
})

const jobSearch = strict({
  schema_version: z.union([z.literal(2), z.literal(3)]),
  updated_week: week,
  applications: z.array(z.discriminatedUnion("state", [liveCard, closedCard])),
  stats,
  notes: z.array(note),
})

export type JobSearch = z.infer<typeof jobSearch>
export type Application = JobSearch["applications"][number]

/** Parses the file's text; throws, so the build fails, on anything the contract does not allow. */
export function parseJobSearch(text: string): JobSearch {
  // Rule 5: a cheap catch for pay, anywhere in the file, keys included.
  if (/[£$€]/.test(text))
    throw new Error("job-search.json holds a currency sign (contract rule 5)")
  return jobSearch.parse(JSON.parse(text))
}

/**
 * The data, or undefined while the file does not exist (then the page is not built). Only tests set
 * JOB_SEARCH_DATA, to build with the fictional fixture or with no file; no workflow sets it.
 */
export function loadJobSearch(): JobSearch | undefined {
  return hasJobSearch()
    ? parseJobSearch(readFileSync(jobSearchFile(), "utf8"))
    : undefined
}

const jobSearchFile = () =>
  process.env.JOB_SEARCH_DATA ?? "src/data/job-search.json"

/** Whether the data file exists, without reading it: the menu item follows the page, and an invalid file fails the page's own build. */
export const hasJobSearch = () => existsSync(jobSearchFile())

const DAY = 86_400_000
const monthName = (year: number, month0: number) =>
  new Date(Date.UTC(year, month0, 1)).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  })

/** "2026-10" as "October 2026": dates show as months only. */
export const monthLabel = (m: string) =>
  monthName(Number(m.slice(0, 4)), Number(m.slice(5)) - 1)

/** The month an ISO week falls in (the month of its Thursday), as "November 2026". */
export function weekMonthLabel(w: string) {
  const [year, num] = w.split("-W").map(Number)
  const jan4 = new Date(Date.UTC(year, 0, 4))
  const monday = jan4.getTime() - ((jan4.getUTCDay() + 6) % 7) * DAY
  const thursday = new Date(monday + ((num - 1) * 7 + 3) * DAY)
  return monthName(thursday.getUTCFullYear(), thursday.getUTCMonth())
}

const inDays = (n: number) => `${n} ${n === 1 ? "day" : "days"}`

/** What a card says about timing. A null count says nothing: it never means "no reply". */
export function timingLines(c: Application) {
  const lines: string[] = []
  // "No reply for 0 days" says nothing the card's month doesn't
  if (c.state === "live" && c.no_reply_days !== null && c.no_reply_days > 0)
    lines.push(`No reply for ${inDays(c.no_reply_days)}`)
  const sameDay =
    c.state === "closed" &&
    c.outcome === "rejected" &&
    c.days_to_outcome !== null &&
    c.days_to_first_reply === c.days_to_outcome
  // A rejection that was also the first reply is one line, not two
  if (c.days_to_first_reply !== null && !sameDay)
    lines.push(`First reply after ${inDays(c.days_to_first_reply)}`)
  if (c.state === "closed" && c.days_to_outcome !== null) {
    const days = c.days_to_outcome
    if (c.outcome === "rejected")
      lines.push(
        days === 0
          ? "Rejected the same day I applied"
          : `Rejected ${inDays(days)} after I applied`
      )
    // A "closed" card is me giving up on a reply that never came, not a company's decision
    else if (c.outcome === "closed")
      lines.push(
        c.days_to_first_reply === null
          ? `No reply after ${inDays(days)}, so I gave up`
          : `I gave up after ${inDays(days)}`
      )
    else lines.push(`${OUTCOMES[c.outcome]} after ${inDays(days)}`)
  }
  return lines
}

export const outcomeLabel = (c: Application) =>
  c.state === "live"
    ? "In flight"
    : c.outcome === "closed"
      ? "Lost in space"
      : OUTCOMES[c.outcome]
