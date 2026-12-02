// Reading time, worked out at build time from a post's own text (so the sidebar, the post's meta line and the
// blog cards never disagree). Pure functions: tests in src/tests/ReadingTime.test.ts, and Stryker mutates this file.

/** How many words a visitor reads in a minute. The Job Tracker blog sketch used 230. */
export const WORDS_PER_MINUTE = 230

/**
 * The words a visitor reads in a post's markdown or MDX source. Imports, exports, comments, code fences, image
 * markup, link addresses and JSX tags (with their attributes) are dropped. A word is any run of non-space
 * characters with a letter or digit in it, so a lone "#", "-", "—" or emoji is not one.
 */
export function countWords(source: string): number {
  const text = source
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, " ")
    // These two drop whole lines: the line break stays, so nothing needs a space in its place
    .replace(/^[ \t]*(?:import|export)\b.*/gm, "")
    .replace(/^[ \t]*(?:```|~~~).*/gm, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<\/?[A-Za-z][^>]*>/g, " ")
  return text.split(/\s/).filter(token => /[\p{L}\p{N}]/u.test(token)).length
}

/** Whole minutes to read `words`, rounded to the nearest, and never less than 1. */
export function readingMinutes(
  words: number,
  wordsPerMinute: number = WORDS_PER_MINUTE
): number {
  return Math.max(1, Math.round(words / wordsPerMinute))
}

/** The line shown beside a post's date and on its card, for example "14 min read". */
export function readingTimeLabel(minutes: number): string {
  return `${minutes} min read`
}

/** Whole minutes to read a post, from the body text Astro holds for it (undefined for a post with no body). */
export const postReadingMinutes = (body: string | undefined): number =>
  readingMinutes(countWords(body ?? ""))
