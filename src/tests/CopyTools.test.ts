import { describe, it, expect, beforeAll, afterAll } from "vitest"
import { execFileSync } from "child_process"
import * as fs from "fs"
import * as os from "os"
import * as path from "path"
import {
  TOOLS,
  copyTools,
  toolPackage,
  toolPath,
} from "../../scripts/copy-tools.mjs"

// scripts/copy-tools.mjs copies each tool's npm package into public/tools/<tool>/<version>/ before every build
// (ADR 008). These tests run it on the installed System Design Quest and on a made-up package with a
// standalone page, which the real package doesn't ship.

const script = path.join(process.cwd(), "scripts", "copy-tools.mjs")
// Every tool the site installs. A new tool in TOOLS needs no change here.
const allTools = Object.keys(TOOLS).sort()
const installed = JSON.parse(
  fs.readFileSync(
    path.join(
      process.cwd(),
      "node_modules/@daowolf/system-design-quest/package.json"
    ),
    "utf-8"
  )
) as { version: string }

// Every file under dir, as sorted paths relative to it.
const filesUnder = (dir: string) =>
  fs
    .readdirSync(dir, { recursive: true, encoding: "utf-8" })
    .filter(file => fs.statSync(path.join(dir, file)).isFile())
    .sort()

describe("copy-tools (ADR 008)", () => {
  let temp: string
  let demo: Record<string, string>

  beforeAll(() => {
    temp = fs.mkdtempSync(path.join(os.tmpdir(), "copy-tools-"))
    // A package like a tool's: package.json, and dist/ with its own standalone page.
    const pkg = path.join(temp, "demo-package")
    fs.mkdirSync(path.join(pkg, "dist", "assets"), { recursive: true })
    fs.writeFileSync(
      path.join(pkg, "package.json"),
      JSON.stringify({ name: "demo-tool", version: "2.3.4" })
    )
    fs.writeFileSync(path.join(pkg, "dist", "element.js"), "export {}\n")
    fs.writeFileSync(path.join(pkg, "dist", "assets", "chunk.js"), "// 1\n")
    fs.writeFileSync(path.join(pkg, "dist", "index.html"), "<!doctype html>")
    demo = { "demo-tool": pkg }
  })

  afterAll(() => fs.rmSync(temp, { recursive: true, force: true }))

  describe("Given the installed System Design Quest", () => {
    it("Then its version and dist folder are the installed package's", () => {
      const { dir, version } = toolPackage("system-design-quest")
      expect(version).toBe(installed.version)
      expect(dir).toBe(
        path.join(
          fs.realpathSync("node_modules/@daowolf/system-design-quest"),
          "dist"
        )
      )
    })

    it("Then a page loads its files from its version's folder", () => {
      const base = `/tools/system-design-quest/${installed.version}`
      expect(toolPath("system-design-quest")).toBe(`${base}/element.js`)
      expect(toolPath("system-design-quest", "style.css")).toBe(
        `${base}/style.css`
      )
    })

    it("Then copying puts every file of its dist/ in that folder, byte for byte", () => {
      const out = path.join(temp, "quest")
      copyTools(out)
      const { dir } = toolPackage("system-design-quest")
      const copied = path.join(out, "system-design-quest", installed.version)
      expect(allTools).toContain("system-design-quest")
      expect(fs.readdirSync(out).sort()).toEqual(allTools)
      // A package's own standalone page, should a release ship one, is the one file left out.
      const shipped = filesUnder(dir).filter(
        file => path.basename(file) !== "index.html"
      )
      expect(filesUnder(copied)).toEqual(shipped)
      for (const file of shipped)
        expect(fs.readFileSync(path.join(copied, file))).toEqual(
          fs.readFileSync(path.join(dir, file))
        )
    })
  })

  describe("Given a package with its own standalone page", () => {
    it("When copied into a new folder, Then it gets every file but index.html", () => {
      const out = path.join(temp, "new", "tools")
      copyTools(out, demo)
      const copied = path.join(out, "demo-tool", "2.3.4")
      expect(filesUnder(copied)).toEqual(["assets/chunk.js", "element.js"])
      expect(
        fs.readFileSync(path.join(copied, "assets", "chunk.js"), "utf-8")
      ).toBe("// 1\n")
    })

    it("When copied over an earlier copy, Then only this copy is left", () => {
      const out = path.join(temp, "earlier")
      fs.mkdirSync(path.join(out, "demo-tool", "1.0.0"), { recursive: true })
      fs.writeFileSync(path.join(out, "demo-tool", "1.0.0", "old.js"), "")
      fs.writeFileSync(path.join(out, "retired-tool.js"), "")
      copyTools(out, demo)
      expect(fs.readdirSync(out)).toEqual(["demo-tool"])
      expect(fs.readdirSync(path.join(out, "demo-tool"))).toEqual(["2.3.4"])
    })
  })

  describe("Given the script is run, or only imported", () => {
    it("When run, Then it copies the tools into public/tools", () => {
      const cwd = fs.mkdtempSync(path.join(temp, "run-"))
      execFileSync(process.execPath, [script], { cwd })
      const tools = path.join(cwd, "public", "tools")
      expect(allTools).toContain("system-design-quest")
      expect(fs.readdirSync(tools).sort()).toEqual(allTools)
      for (const name of allTools)
        expect(fs.readdirSync(path.join(tools, name))).toEqual([
          toolPackage(name).version,
        ])
    })

    it("When imported, Then it copies nothing", () => {
      const cwd = fs.mkdtempSync(path.join(temp, "import-"))
      execFileSync(
        process.execPath,
        [
          "--input-type=module",
          "-e",
          `await import(${JSON.stringify(script)})`,
        ],
        { cwd }
      )
      expect(fs.readdirSync(cwd)).toEqual([])
    })
  })
})
