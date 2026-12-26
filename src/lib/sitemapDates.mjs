// @ts-check
// The day each page in the sitemap last changed, and where that day comes from (the `serialize` of the sitemap
// integration in astro.config.mjs). A page gets a day only where the page itself, or the file it is built from, says
// one. Never the build date, and git is not read: the build job may start from the latest commit only.
//
//   a blog post          its frontmatter: `updatedDate`, else `date`, as the day written there
//   the blog             the newest of its posts' days
//   a category page      the newest day among the posts in that category
//   the privacy page     the "Last updated" line in its own text
//   System Design Quest  the build day its package records (dist/chapters.json)
//
// Every other page gets no day: a page with no source is better left undated than given a guess.

import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { toolPackage } from "../../scripts/copy-tools.mjs"

export const SITE = "https://daowolf.com"

const DAY = /^\d{4}-\d{2}-\d{2}$/
const MONTHS =
  "January February March April May June July August September October November December".split(
    " "
  )

// A post's `slug` sets its address; a post without one gets its address from its folder, which this file doesn't
// work out, so that post counts towards the blog and its categories but gets no day of its own.
/** @typedef {{ slug: string | undefined, categories: string[], day: string }} Post */
/** @typedef {{ posts: Post[], privacy: string, quest: string }} Facts */

// ---- Blog posts: the frontmatter between the opening and closing `---`

// Stryker disable next-line StringLiteral: equivalent, as an empty encoding returns a Buffer, which reads as the same text
const readText = (/** @type {string} */ file) => readFileSync(file, "utf8")

const frontmatterOf = (/** @type {string} */ text) =>
  /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1]

const unquote = (/** @type {string} */ value) =>
  value.trim().replace(/^(["'])(.*)\1$/, "$2")

/** One key's value on its own line, without quotes; undefined when there is none. */
function scalar(/** @type {string} */ front, /** @type {string} */ key) {
  const match = new RegExp(`^${key}:[ \\t]*(\\S.*?)[ \\t]*$`, "m").exec(front)
  return match ? unquote(match[1]) : undefined
}

const inlineItems = (/** @type {string} */ text) =>
  text
    .replace(/^\[|\]$/g, "")
    .split(",")
    .map(unquote)
    .filter(Boolean)

function blockItems(/** @type {string} */ front, /** @type {string} */ key) {
  const block = new RegExp(
    `^${key}:[ \\t]*\\r?\\n((?:[ \\t]+-.*\\r?\\n?)+)`,
    "m"
  ).exec(front)
  const lines = block ? block[1].split(/\r?\n/) : []
  return lines
    .map(line => unquote(line.replace(/^[ \t]+-/, "")))
    .filter(Boolean)
}

/** A list under one key: `[a, "b"]` on one line, or `- a` lines below it. */
function items(/** @type {string} */ front, /** @type {string} */ key) {
  const inline = scalar(front, key)
  return inline ? inlineItems(inline) : blockItems(front, key)
}

const isoDay = (/** @type {number} */ time) =>
  new Date(time).toISOString().slice(0, 10)

/** "2026-11-18T12:00:00.000Z" or "2026-11-18" → "2026-11-18"; anything else, or a day that doesn't exist, stops the build. */
function dayOf(/** @type {unknown} */ value, /** @type {string} */ where) {
  const day = String(value).slice(0, 10)
  const time = Date.parse(`${day}T00:00:00Z`)
  if (Number.isNaN(time) || isoDay(time) !== day)
    throw new Error(`${where}: no readable date, got "${value}"`)
  return day
}

const isPost = (/** @type {string} */ name) => /\.mdx?$/.test(name)

/** @param {string} dir @param {import("node:fs").Dirent} entry @returns {string[]} */
const filesIn = (dir, entry) =>
  entry.isDirectory()
    ? postFiles(join(dir, entry.name))
    : [join(dir, entry.name)]

// What the blog collection loads (src/content.config.ts): Markdown files, leaving out any file or folder that starts
// with _, which keeps a draft off the site.
/** @param {string} dir @returns {string[]} */
function postFiles(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .filter(entry => !entry.name.startsWith("_"))
    .flatMap(entry => filesIn(dir, entry))
    .filter(isPost)
}

/** @param {string} file @returns {Post} */
function readPost(file) {
  const front = frontmatterOf(readText(file))
  if (front === undefined) throw new Error(`${file}: no frontmatter`)
  const written = scalar(front, "updatedDate") ?? scalar(front, "date")
  return {
    slug: scalar(front, "slug"),
    categories: items(front, "categories"),
    day: dayOf(written, `${file}: date`),
  }
}

/** @param {string} blogDir the blog's content folder @returns {Post[]} */
export const readPosts = blogDir => postFiles(blogDir).map(readPost)

// ---- The privacy page and the tool's package

/** @param {string} source the privacy page's own text */
export function readPrivacyDay(source) {
  const match = /Last updated (\d{1,2}) ([A-Za-z]+) (\d{4})/.exec(source)
  if (!match) throw new Error('the privacy page has no "Last updated" date')
  const [, day, name, year] = match
  const month = MONTHS.indexOf(name) + 1
  if (month === 0)
    throw new Error(`the privacy page's date has an unknown month "${name}"`)
  const mm = String(month).padStart(2, "0")
  return dayOf(`${year}-${mm}-${day.padStart(2, "0")}`, "the privacy page")
}

/** @param {string} distDir a tool package's dist/ folder */
export function readQuestDay(distDir) {
  const { built } = JSON.parse(readText(join(distDir, "chapters.json")))
  if (!DAY.test(String(built)))
    throw new Error(`chapters.json: "built" is not a YYYY-MM-DD day: ${built}`)
  return built
}

/**
 * Everything the table below is built from, read from the repository at `root`.
 * @param {string} root
 * @param {string} [questDist] the Quest package's dist/ folder
 * @returns {Facts}
 */
export const readFacts = (
  root,
  questDist = toolPackage("system-design-quest").dir
) => ({
  posts: readPosts(join(root, "src/content/blog")),
  privacy: readPrivacyDay(readText(join(root, "src/pages/privacy.astro"))),
  quest: readQuestDay(questDist),
})

// ---- The table: page address → day

/** @param {Post[]} posts @returns {string | undefined} */
const newest = posts =>
  posts
    .map(post => post.day)
    .sort()
    .at(-1)

/** @param {Map<string, string>} table @param {string} route @param {string | undefined} day */
function put(table, route, day) {
  if (day) table.set(`${SITE}${route}`, day)
}

/** @param {Map<string, string>} table @param {Post[]} posts */
function putBlog(table, posts) {
  put(table, "/blog/", newest(posts))
  const slugs = new Set(posts.flatMap(post => post.categories))
  for (const slug of slugs) {
    const own = posts.filter(post => post.categories.includes(slug))
    put(table, `/blog/category/${slug}/`, newest(own))
  }
}

/** @param {Facts} facts @returns {Map<string, string>} */
export function lastmodTable({ posts, privacy, quest }) {
  /** @type {Map<string, string>} */
  const table = new Map()
  for (const post of posts)
    if (post.slug) put(table, `/blog/${post.slug}/`, post.day)
  putBlog(table, posts)
  put(table, "/privacy/", privacy)
  put(table, "/projects/system-design-quest/", quest)
  return table
}

/**
 * The `serialize` of the sitemap integration: a page with a day gets it as its `lastmod`; any other page is written as
 * it is, with no `lastmod`.
 * @param {Map<string, string>} table
 * @returns {<T extends { url: string }>(item: T) => T}
 */
export const lastmodSerializer = table => item => {
  const day = table.get(item.url)
  return day ? { ...item, lastmod: day } : item
}
