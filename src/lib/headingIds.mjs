// Heading ids for the blog's Markdown and MDX (the `hastPlugins` of the processor in astro.config.mjs).
//
// Astro makes an id from a heading with github-slugger, which drops an emoji but leaves its invisible "variation
// selector", so a heading that starts with an emoji got an id that began with an invisible character (and then a
// hyphen), and a copied link carried it as %EF%B8%8F. This makes the same ids, from the heading text with the
// invisible characters and anything before the first letter or digit (an emoji, a flag, a symbol) taken out first.
// A heading that starts with a letter or a digit, such as every heading in the existing posts, gets exactly the id it
// always had (src/tests/HeadingIds.test.ts checks them).

// @ts-check
import Slugger from "github-slugger"

// Format characters (zero-width space, joiners, direction marks, soft hyphen, the byte order mark), variation
// selectors, the keycap mark and the two Hangul filler characters that draw as blanks.
const INVISIBLE = /[\p{Cf}\p{Variation_Selector}\u20E3\u3164\uFFA0]/gu
// Whatever starts a heading that is not a letter, a digit or an underscore: an emoji (with its skin tone, a flag or
// a keycap), a symbol, spaces. github-slugger drops these but turns the space after them into a hyphen, so the id
// would start with one.
const LEADING_NON_WORD = /^[^\p{L}\p{N}_]+/u

/**
 * The heading's text as the slug sees it: no invisible characters, and nothing but a letter, digit or underscore
 * first.
 * @param {string} text
 * @returns {string}
 */
export function headingTextForId(text) {
  return text.replace(INVISIBLE, "").replace(LEADING_NON_WORD, "").trim()
}

/**
 * The id for a heading, unique among the ones `slugger` has made (a repeat gets -1, -2 ...). A heading with nothing
 * but an emoji becomes "section".
 * @param {string} text
 * @param {Slugger} slugger
 * @returns {string}
 */
export function headingId(text, slugger) {
  return slugger.slug(headingTextForId(text) || "section")
}

/**
 * @typedef {{ tagName: string, properties?: { id?: unknown }, type?: string, value?: string, children?: HeadingNode[] }} HeadingNode
 * @typedef {{ textContent(node: HeadingNode): string, setProperty(node: HeadingNode, name: string, value: string): void, data?: { astro?: { frontmatter?: Record<string, unknown> } } }} HeadingContext
 */

/**
 * The string an MDX expression such as {frontmatter.title} or {frontmatter["a"][0]} stands for, or undefined. This
 * is how Astro's own heading ids read it, so a heading that uses one gets the same id with or without this plugin.
 * @param {string} expression
 * @param {Record<string, unknown>} frontmatter
 * @returns {string | undefined}
 */
export function resolveFrontmatterExpression(expression, frontmatter) {
  if (
    !expression.startsWith("frontmatter.") &&
    !expression.startsWith("frontmatter[")
  )
    return undefined
  const path = expression.slice("frontmatter".length)
  const parts = []
  for (const match of path.matchAll(
    /\.(\w+)|\[(\d+)\]|\["([^"]+)"\]|\['([^']+)'\]/g
  ))
    parts.push(match[1] ?? match[2] ?? match[3] ?? match[4])
  if (parts.length === 0) return undefined
  /** @type {unknown} */
  let value = frontmatter
  for (const key of parts) {
    if (value == null || typeof value !== "object") return undefined
    value = /** @type {Record<string, unknown>} */ (value)[key]
  }
  return typeof value === "string" ? value : undefined
}

/**
 * The text of a heading with its frontmatter expressions filled in, as Astro reads it.
 * @param {HeadingNode} node
 * @param {Record<string, unknown>} frontmatter
 * @returns {string}
 */
export function headingTextWithFrontmatter(node, frontmatter) {
  let text = ""
  if (node.type === "mdxFlowExpression" || node.type === "mdxTextExpression") {
    if (node.value != null)
      text +=
        resolveFrontmatterExpression(node.value.trim(), frontmatter) ??
        node.value
  } else if (node.value != null) {
    text += node.value
  }
  for (const child of node.children ?? [])
    text += headingTextWithFrontmatter(child, frontmatter)
  return text
}

/**
 * A Sätteri hast plugin, run before Astro's own heading ids: it gives each heading without an id its clean id, and
 * Astro then keeps it and lists it in the post's `headings`. One slugger per document, like Astro's.
 */
export function cleanHeadingIdsPlugin() {
  return () => {
    const slugger = new Slugger()
    return {
      name: "clean-heading-ids",
      element: {
        filter: ["h1", "h2", "h3", "h4", "h5", "h6"],
        /**
         * @param {HeadingNode} node
         * @param {HeadingContext} ctx
         */
        visit(node, ctx) {
          if (typeof node.properties?.id === "string") return
          const raw = ctx.textContent(node)
          const text = raw.includes("frontmatter")
            ? headingTextWithFrontmatter(
                node,
                ctx.data?.astro?.frontmatter ?? {}
              )
            : raw
          ctx.setProperty(node, "id", headingId(text, slugger))
        },
      },
    }
  }
}
