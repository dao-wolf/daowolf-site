/**
 * What a project's card says that the tool's installed npm package already knows: its version and, where the
 * package records them, the month it was built and its size. Read at build time from the package the page
 * serves (pinned in pnpm-lock.yaml), so the card can't drift from the tool. Not for projects.ts, which Node
 * reads without a build.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { TOOLS, toolPackage } from "../../scripts/copy-tools.mjs"

/** A count and what it counts, e.g. [119, "challenges"] */
export type Size = [number, string][]

export interface ToolFacts {
  version: string
  /** Its source, e.g. "https://github.com/dao-wolf/system-design-quest" */
  repo: string
  /** e.g. "Oct 2026" */
  built?: string
  size?: Size
}

interface Chapter {
  kind?: string
  challenges: unknown[]
}

/** System Design Quest's build month and size, from its dist/chapters.json */
export function questFacts({
  built,
  chapters,
}: {
  built: string
  chapters: Chapter[]
}): Pick<ToolFacts, "built" | "size"> {
  // Training chapters have no kind; a new kind needs its own count on the card
  const other = chapters.find(
    ({ kind }) => kind !== undefined && kind !== "quest"
  )
  if (other)
    throw new Error(
      `Quest chapter kind "${other.kind}" isn't counted on the card`
    )
  const quests = chapters.filter(({ kind }) => kind === "quest").length
  return {
    built: month(built),
    size: [
      [chapters.length - quests, "chapters"],
      [quests, "quests"],
      [chapters.flatMap(chapter => chapter.challenges).length, "challenges"],
    ],
  }
}

// How to read a tool's build date and size from its dist/ folder, by slug. A tool without one gets its
// version and source only, and its card falls back to the size in projects.ts.
const READERS: Record<
  string,
  (dist: string) => Pick<ToolFacts, "built" | "size">
> = {
  "system-design-quest": dist =>
    // Stryker disable next-line StringLiteral: equivalent, as JSON.parse reads a Buffer as text too
    questFacts(JSON.parse(readFileSync(join(dist, "chapters.json"), "utf8"))),
}

/** The facts for a project that's an installed tool; undefined for any other project */
export function toolFacts(slug: string): ToolFacts | undefined {
  if (!Object.hasOwn(TOOLS, slug)) return undefined
  const { dir, version, repository } = toolPackage(slug)
  return {
    version,
    repo: githubRepo(slug, repository),
    ...READERS[slug]?.(dir),
  }
}

// A GitHub repository as npm records it on publish: https (with or without "git+") or "git+ssh", with or
// without ".git". Group 1 is "owner/name"; an owner has letters, digits and hyphens only
const GITHUB =
  /^(?:(?:git\+)?https:\/\/|git\+ssh:\/\/git@)github\.com\/([\dA-Za-z-]+\/[\w.-]+?)(?:\.git)?$/

/** package.json's repository → its page, e.g. "git+https://github.com/dao-wolf/x.git" → "https://github.com/dao-wolf/x" */
export function githubRepo(
  tool: string,
  repository: string | { url?: string } | undefined
) {
  const url = typeof repository === "string" ? repository : repository?.url
  const path = GITHUB.exec(String(url))?.[1]
  // A card links its tool's source, so a package that names no GitHub repository fails the build
  if (!path)
    throw new Error(`${tool}'s package names no GitHub repository: "${url}"`)
  return `https://github.com/${path}`
}

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")

/** "2026-10-28" → "Oct 2026", the same on every Node version (newer ICU writes "Sept" for en-GB) */
export function month(date: string) {
  // Stryker disable next-line ArrayDeclaration: equivalent, as any other array also leaves the month undefined
  const [, year, number] = /^(\d{4})-(\d{2})-\d{2}$/.exec(date) ?? []
  const name = MONTHS[Number(number) - 1]
  if (!name) throw new Error(`Not a YYYY-MM-DD date: "${date}"`)
  return `${name} ${year}`
}
