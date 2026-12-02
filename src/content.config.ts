import { defineCollection } from "astro:content"
import { glob } from "astro/loaders"
import { blogSchema } from "./lib/blogSchema"
import { blogPatterns, wantsFixtures } from "./lib/blogPatterns"
import { categoryProblems } from "./lib/categories"
import categories from "./data/categories.json"

// The one list of categories (src/data/categories.json) is checked when the site builds, and a post can only use
// a slug from it, so a spelling variant can't make an extra category page.
const problems = categoryProblems(categories)
if (problems.length > 0)
  throw new Error(`src/data/categories.json: ${problems.join("; ")}`)
const CATEGORY_SLUGS = categories.map(c => c.slug) as [string, ...string[]]

const blog = defineCollection({
  // Each post is src/content/blog/<folder>/index.md (or .mdx). Its id comes
  // from the frontmatter `slug`, which sets the URL: /blog/<slug>/. Files and
  // folders starting with _ are skipped, as legacy collections did, for drafts.
  // Test builds also load _fixtures/ (src/lib/blogPatterns.ts).
  loader: glob({
    pattern: blogPatterns(wantsFixtures(process.env)),
    base: "./src/content/blog",
  }),
  // Type-check frontmatter using a schema (src/lib/blogSchema.ts)
  schema: blogSchema(CATEGORY_SLUGS),
})

export const collections = { blog }
