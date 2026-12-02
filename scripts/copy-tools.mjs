// Copies each embedded tool's built files from its npm package into public/tools/<name>/<version>/ (ADR 008).
// A new version gets a new folder, so a file's address never changes its content and the deploy can let
// browsers keep it for a year. public/tools/ is gitignored: the package, pinned in pnpm-lock.yaml, is the source.
//
//   node scripts/copy-tools.mjs        runs before `astro dev` and `astro build`

import { cpSync, readFileSync, rmSync } from "node:fs"
import { createRequire } from "node:module"
import { basename, dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

// Tool name (its folder under /tools/) → npm package.
export const TOOLS = {
  "system-design-quest": "@daowolf/system-design-quest",
  "aptitude-training": "@daowolf/aptitude-training",
}

const require = createRequire(import.meta.url)

// The installed package's version, repository and dist/ folder. `tools` defaults to TOOLS; tests pass their own.
/** @param {string} name @param {Record<string, string>} [tools] */
export function toolPackage(name, tools = TOOLS) {
  const manifest = require.resolve(`${tools[name]}/package.json`)
  // Stryker disable next-line StringLiteral: equivalent, as JSON.parse reads a Buffer as text too
  const { version, repository } = JSON.parse(readFileSync(manifest, "utf8"))
  return { dir: join(dirname(manifest), "dist"), version, repository }
}

// The address a page loads a tool's file from.
export const toolPath = (name, file = "element.js") =>
  `/tools/${name}/${toolPackage(name).version}/${file}`

// Everything in dist/ except the package's own standalone page.
/** @param {string} [out] @param {Record<string, string>} [tools] */
// Stryker disable next-line StringLiteral: only the script's own run uses the default (tested in a child process)
export function copyTools(out = "public/tools", tools = TOOLS) {
  rmSync(out, { recursive: true, force: true })
  for (const name of Object.keys(tools)) {
    const { dir, version } = toolPackage(name, tools)
    cpSync(dir, join(out, name, version), {
      recursive: true,
      filter: src => basename(src) !== "index.html",
    })
  }
}

// Stryker disable next-line all: tested by running and importing the script in a child process, which mutants don't reach
if (process.argv[1] === fileURLToPath(import.meta.url)) copyTools()
