// The blog page's big card: the newest published post shows larger for 14 days after its date, then becomes a
// normal card. Worked out when the site builds (no script), with "now" passed in so a test can pick any date. The
// card goes back to normal at the first deploy after day 14. The site has no scheduled rebuild, so with no deploy
// it stays until the next one.

/** How many days after its date the newest post keeps the big card. */
export const FEATURED_DAYS = 14
const DAY_MS = 24 * 60 * 60 * 1000

/**
 * The post to show as the big card, or undefined. Only posts already dated (not after `now`) can be it, the
 * newest of those wins (the first in the list on a tie), and it must be at most `days` days old: a post exactly 14
 * days old still has it, one millisecond older does not. A future-dated post never has it.
 */
export function pickFeatured<T extends { date: Date }>(
  posts: readonly T[],
  now: Date,
  days: number = FEATURED_DAYS
): T | undefined {
  let newest: T | undefined
  for (const post of posts) {
    if (post.date.getTime() > now.getTime()) continue
    if (!newest || post.date.getTime() > newest.date.getTime()) newest = post
  }
  if (!newest) return undefined
  return now.getTime() - newest.date.getTime() <= days * DAY_MS
    ? newest
    : undefined
}
