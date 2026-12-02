// The date the site is built "at", for the big card's 14-day rule (src/lib/featuredPost.ts). A test build
// (BLOG_TEST_FIXTURES=1, set by src/tests/support/buildSite.ts) may set BLOG_TEST_NOW to an ISO date so a test can
// build the page as it would look on any day. A normal build ignores it, so a stray variable can never change the
// live site.

export const TEST_NOW_ENV = "BLOG_TEST_NOW"

export function buildNow(
  env: Record<string, string | undefined>,
  real: Date = new Date()
): Date {
  if (env.BLOG_TEST_FIXTURES !== "1") return real
  const wanted = env[TEST_NOW_ENV]
  if (wanted === undefined) return real
  const date = new Date(wanted)
  if (Number.isNaN(date.getTime()))
    throw new Error(`${TEST_NOW_ENV} is not a date: ${wanted}`)
  return date
}
