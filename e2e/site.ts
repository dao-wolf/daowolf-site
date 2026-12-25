// What the build contains, read from dist/ (or SITE_DIST, the build a deployed site serves), so the tests find
// each tool page wherever it lives and cover a new one as soon as it's built.

import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

export const DIST = process.env.SITE_DIST ?? "dist"

export interface ToolPage {
  /** The page's address, for example /projects/system-design-quest/ */
  path: string
  /** The tool's folder under /tools/, which is also its element's tag */
  tool: string
  version: string
}

// The address of a built HTML file: a/index.html is /a/.
const address = (file: string) => `/${file.replace(/(^|\/)index\.html$/, "$1")}`

/** Every page in the build outside tools/ (the tools' own files), with its HTML. */
export function builtPages(dist = DIST) {
  return readdirSync(dist, { recursive: true, encoding: "utf8" })
    .filter(file => file.endsWith(".html") && !file.startsWith("tools/"))
    .sort()
    .map(file => ({
      path: address(file),
      html: readFileSync(join(dist, file), "utf8"),
    }))
}

// A script loaded from a tool's version folder, as scripts/copy-tools.mjs lays it out (ADR 008).
const TOOL_SCRIPT = /<script\b[^>]*\bsrc="\/tools\/([a-z0-9-]+)\/([^/"]+)\//g

/**
 * Each page that loads a tool's script, once per tool. A redirect page loads nothing, so it's never one.
 * Throws if a page loads a tool without holding its element, since nothing would render.
 */
export function toolPages(dist = DIST): ToolPage[] {
  return builtPages(dist).flatMap(({ path, html }) => {
    const tools = new Map(
      [...html.matchAll(TOOL_SCRIPT)].map(([, tool, version]) => [
        tool,
        version,
      ])
    )
    return [...tools].map(([tool, version]) => {
      if (!html.includes(`<${tool}`))
        throw new Error(`${path} loads /tools/${tool}/ but has no <${tool}>`)
      return { path, tool, version }
    })
  })
}

/** The tools the build installed: one folder each in dist/tools/ (scripts/copy-tools.mjs). */
export const installedTools = (dist = DIST) =>
  readdirSync(join(dist, "tools"), { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .sort()

/** The site pages every browser check covers, besides the tool pages. */
export const KEY_PAGES = [
  { page: "home", path: "/" },
  { page: "services", path: "/services/" },
  { page: "projects", path: "/projects/" },
  { page: "blog", path: "/blog/" },
  { page: "blog category", path: "/blog/category/career/" },
  { page: "Initiative Playbook", path: "/initiative-playbook/" },
  { page: "Initiative Playbook v2", path: "/initiative-playbook/v2/" },
  { page: "blog post", path: "/blog/triple-diamond-initiative-playbook/" },
  { page: "Job Tracker post", path: "/blog/agentic-career-os/" },
  { page: "privacy", path: "/privacy/" },
]

/** Strips a trailing slash, to compare addresses: Astro's redirect pages forward without one. */
export const trimSlash = (path: string) => path.replace(/(.)\/$/, "$1")
