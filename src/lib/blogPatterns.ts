// Which files the blog collection loads (src/content.config.ts). A leading _ keeps a file or folder unpublished,
// as the legacy collections did, for drafts. Test builds (BLOG_TEST_FIXTURES=1, set by
// src/tests/support/buildSite.ts) also load the folder _fixtures, so a stand-in post can be rendered for tests and
// can never reach the live site: a normal build skips it like any other draft.

export const TEST_FIXTURES_ENV = "BLOG_TEST_FIXTURES"

export function blogPatterns(withFixtures: boolean): string[] {
  if (!withFixtures) return ["**/*.{md,mdx}", "!**/_*", "!**/_*/**"]
  // Anything starting with _ is skipped (a skipped folder takes its files with it), except a top-level folder named
  // exactly _fixtures: not _fixtures2 or _fixtures.md, and not a _fixtures folder further down
  return [
    "**/*.{md,mdx}",
    "!**/_!(fixtures)",
    "!**/_fixtures?*",
    "!?*/**/_fixtures",
  ]
}

/** True when the build asked for the test fixtures. Only the exact value "1" counts. */
export const wantsFixtures = (env: Record<string, string | undefined>) =>
  env[TEST_FIXTURES_ENV] === "1"
