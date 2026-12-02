// The blog's categories: one list in src/data/categories.json, which the post schema (src/content.config.ts), the
// pills on the cards and the category pages (/blog/category/<slug>/) all read. Pure functions, covered by unit tests.

export interface Category {
  slug: string
  label: string
  description: string
  /** The vault's own subject tags this category covers (the list follows the vault's tags over time) */
  vaultTags: string[]
}

/** Never a category, a label or a vault tag on the public site. */
export const DENIED_CATEGORY_WORDS = ["finance", "legal", "personal"]

const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** What is wrong with the list, one line each; empty when it is fine. */
export function categoryProblems(list: readonly Category[]): string[] {
  const problems: string[] = []
  const seen = new Set<string>()
  if (list.length === 0) problems.push("the list has no categories")
  for (const category of list) {
    const name = category.slug || "(no slug)"
    if (!KEBAB.test(category.slug))
      problems.push(
        `${name}: the slug must be lower-case words joined by hyphens`
      )
    if (seen.has(category.slug)) problems.push(`${name}: listed twice`)
    seen.add(category.slug)
    if (category.label.trim() === "") problems.push(`${name}: no label`)
    if (category.description.trim() === "")
      problems.push(`${name}: no description`)
    if (category.vaultTags.length === 0) problems.push(`${name}: no vault tags`)
    const words = [category.slug, category.label, ...category.vaultTags]
    for (const word of words)
      if (DENIED_CATEGORY_WORDS.includes(word.trim().toLowerCase()))
        problems.push(`${name}: "${word}" can never be a category or vault tag`)
  }
  return problems
}

/** Where a category's page is. */
export const categoryUrl = (slug: string): string => `/blog/category/${slug}/`

/** The categories that at least one post uses, in the list's order. */
export function categoriesInUse(
  list: readonly Category[],
  posts: readonly { categories: readonly string[] }[]
): Category[] {
  return list.filter(category =>
    posts.some(post => post.categories.includes(category.slug))
  )
}

/** The category for a slug; throws for one that is not on the list, which the post schema already prevents. */
export function categoryFor(list: readonly Category[], slug: string): Category {
  const found = list.find(category => category.slug === slug)
  if (!found) throw new Error(`Unknown category: ${slug}`)
  return found
}
