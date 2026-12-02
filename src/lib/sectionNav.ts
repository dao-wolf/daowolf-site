// The section navigation of a blog post (sketch F): pills for each H2, a progress bar under them with a dot under
// each pill, and a counter. Everything that can be worked out without a browser is here, as pure functions, so
// the unit tests (src/tests/SectionNav.test.ts) and Stryker cover it. The section navigation
// component (a later change) measures the page in a script and passes the numbers in.

/** A heading as Astro's render() returns it. */
export interface Heading {
  depth: number
  slug: string
  text: string
}

export interface Section {
  /** The H2's id, which the pill and the dot link to */
  id: string
  /** The full heading text, for the dot's tooltip */
  title: string
  /** What the pill shows: the heading's emoji and a short name, or the heading text if no name is given */
  label: string
}

// An emoji at the start, with its variation selector or skin tone and any joined parts (a person with a laptop is
// one emoji, so is a family of three).
const PART = "\\p{Extended_Pictographic}(?:\\uFE0F|[\\u{1F3FB}-\\u{1F3FF}])?"
const LEADING_EMOJI = new RegExp(`^${PART}(?:\\u200D${PART})*`, "u")

/** The emoji a heading starts with, or "". */
export function leadingEmoji(text: string): string {
  return LEADING_EMOJI.exec(text)?.[0] ?? ""
}

/**
 * One section per H2. `labels` are the post's short names (frontmatter `sectionLabels`), in heading order: a
 * pill shows the heading's own emoji and the short name, and a blank name falls back to the whole heading.
 * The headings will change before the post is final, so a list of the wrong length fails the build instead of
 * quietly putting a name on the wrong pill.
 */
export function buildSections(
  headings: readonly Heading[],
  labels: readonly string[] = []
): Section[] {
  const h2s = headings.filter(heading => heading.depth === 2)
  if (h2s.length === 0)
    throw new Error("A post with sectionNav needs at least one H2 heading")
  if (labels.length > 0 && labels.length !== h2s.length)
    throw new Error(
      `sectionLabels has ${labels.length} entries but the post has ${h2s.length} H2 headings`
    )
  return h2s.map((heading, i) => {
    const short = labels[i]?.trim() ?? ""
    const emoji = leadingEmoji(heading.text)
    const label =
      short === ""
        ? heading.text
        : leadingEmoji(short) !== "" || emoji === ""
          ? short
          : `${emoji} ${short}`
    return { id: heading.slug, title: heading.text, label }
  })
}

/** How close to the bottom counts as "the end", in pixels. */
export const END_TOLERANCE = 2
export const isAtEnd = (scrollY: number, maxScroll: number): boolean =>
  scrollY >= maxScroll - END_TOLERANCE

/**
 * The section being read: the last heading at or above the reading line. At the very bottom the last section
 * may never reach the line, so it counts as current there.
 */
export function currentIndex(
  tops: readonly number[],
  line: number,
  atEnd = false
): number {
  if (atEnd) return tops.length - 1
  let current = 0
  tops.forEach((top, i) => {
    if (top <= line) current = i
  })
  return current
}

/** Where the "reading point" sits for the minutes left: this far down the screen. */
export const READING_POINT = 0.3

export interface ProgressInput {
  scrollY: number
  viewportHeight: number
  /** The post body's top, as a document position */
  bodyTop: number
  bodyHeight: number
  maxScroll: number
  atEnd: boolean
}

/** How much of the post body is above the reading point, from 0 to 1; exactly 1 at the very end. */
export function readProgress(input: ProgressInput): number {
  if (input.atEnd) return 1
  const reach = READING_POINT * input.viewportHeight - input.bodyTop
  const done = input.scrollY + reach
  const span = Math.min(input.bodyHeight, input.maxScroll + reach)
  return clamp01(done / Math.max(1, span))
}

/** Minutes left to read, never below 1 (the counter says "done" at the very end instead). */
export const minutesLeft = (totalMinutes: number, progress: number): number =>
  Math.max(1, Math.round(totalMinutes * (1 - progress)))

/** The counter beside the pills, for example "2 of 6 · 12 min left". */
export function counterText(
  index: number,
  count: number,
  minutes: number,
  atEnd: boolean
): string {
  return `${index + 1} of ${count} · ${atEnd ? "done" : `${minutes} min left`}`
}

export interface FillInput {
  /** The reading line, as a document position */
  line: number
  /** Each H2's top, as a document position */
  tops: readonly number[]
  /** Each pill's centre, in pixels along the bar */
  centres: readonly number[]
  /** The bar's full width: where the last pill ends */
  laneWidth: number
  bodyTop: number
  /** Where the last section's fill finishes, as a document position */
  endLine: number
  atEnd: boolean
}

/**
 * How far the fill reaches along the bar, in pixels. It runs from pill centre to pill centre, reaching a dot as
 * its heading reaches the reading line, and the very end of the page fills the bar completely.
 */
export function fillWidth(input: FillInput): number {
  const { line, tops, centres, laneWidth, bodyTop, endLine, atEnd } = input
  if (atEnd) return laneWidth
  if (line < tops[0])
    return (
      centres[0] * clamp01((line - bodyTop) / Math.max(1, tops[0] - bodyTop))
    )
  const i = currentIndex(tops, line)
  const last = i + 1 >= tops.length
  const from = centres[i]
  const to = last ? laneWidth : centres[i + 1]
  const end = last ? endLine : tops[i + 1]
  return (
    from + (to - from) * clamp01((line - tops[i]) / Math.max(1, end - tops[i]))
  )
}

/** Which dots the fill has reached. Half a pixel of slack covers rounding. */
export const dotsLit = (centres: readonly number[], x: number): boolean[] =>
  centres.map(centre => centre <= x + 0.5)

/**
 * Where the row of pills should scroll to so the current pill is fully in view with `pad` pixels to spare,
 * or null if it already is.
 */
export function keepInView(
  pill: { left: number; width: number },
  view: { scrollLeft: number; clientWidth: number },
  pad: number
): number | null {
  // A pill wider than the row can't fit: show its start, and leave the row alone once it is there
  if (pill.width + 2 * pad > view.clientWidth) {
    const start = Math.max(0, pill.left - pad)
    return start === view.scrollLeft ? null : start
  }
  if (pill.left - pad < view.scrollLeft) return Math.max(0, pill.left - pad)
  const right = pill.left + pill.width + pad
  if (right > view.scrollLeft + view.clientWidth)
    return right - view.clientWidth
  return null
}

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n))
