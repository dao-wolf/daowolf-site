// The frontmatter every blog post must have (used by src/content.config.ts). Kept apart from it so a unit test can
// feed it posts and see them accepted or refused: the content config itself only loads inside Astro.

import { z } from "astro/zod"

/** `categorySlugs` come from src/data/categories.json, so a spelling variant can't make an extra category page. */
export function blogSchema(categorySlugs: [string, ...string[]]) {
  return z.object({
    title: z.string(),
    description: z.string().optional(),
    // Transform string to Date object
    date: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    heroImage: z.string().optional(),
    // One or two categories, each a slug from src/data/categories.json.
    categories: z
      .array(z.enum(categorySlugs))
      .min(1)
      .max(2)
      .refine(list => new Set(list).size === list.length, "no repeats"),
    // Opt in to the section navigation (sketch F): pills for each H2, a progress bar and a counter. Off by default,
    // so other posts don't change. sectionLabels are short names for the pills, one per H2 in order; a blank one
    // falls back to the heading text. The build fails if the count doesn't match the H2s.
    sectionNav: z.boolean().default(false),
    sectionLabels: z.array(z.string()).optional(),
  })
}
