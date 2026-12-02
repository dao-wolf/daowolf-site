import { describe, it, expect } from "vitest"
import { execFileSync } from "node:child_process"
import { readFileSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"
import { identifiersIn, MADE_UP, unlisted } from "./support/identifiers"

// This repository is public, so no file may hold a real AWS account number, ARN, access key, CloudFront
// distribution ID or email address, not even as the sample in a test. The shapes are the ones in
// support/identifiers.ts; the invented values the tests and docs use are listed there too.
//
// A real distribution ID once sat in a leak-check test as its "sample" and no pattern search noticed, because a
// sample looks like any other value. So this reads every tracked text file and fails on any value of one of the
// shapes that is not on the made-up list.

const SKIPPED_FILES = new Set(["pnpm-lock.yaml"])
const SKIPPED_FOLDERS = new Set([
  ".git",
  ".astro",
  ".stryker-tmp",
  "dist",
  "node_modules",
  "playwright-report",
  "reports",
  "test-results",
])

/** The tracked files; where there is no git (a copy of the repository made by a test tool), the files on disk. */
function trackedFiles(): string[] {
  try {
    return execFileSync("git", ["ls-files", "-z"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    })
      .split("\0")
      .filter(Boolean)
  } catch {
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap(name => {
        const path = dir === "." ? name : join(dir, name)
        if (SKIPPED_FOLDERS.has(name)) return []
        return statSync(path).isDirectory() ? walk(path) : [path]
      })
    return walk(".")
  }
}

/** Text files only: a file with a zero byte near its start is an image or another binary. */
function textOf(path: string): string | undefined {
  const bytes = readFileSync(path)
  return bytes.subarray(0, 8000).includes(0)
    ? undefined
    : bytes.toString("utf8")
}

/** Where each value that has a shape but is not made up was found; the values themselves are never printed. */
function problemsIn(files: Record<string, string>): string[] {
  return Object.entries(files).flatMap(([path, text]) =>
    unlisted(text).map(found => `${path}: ${found.kind}`)
  )
}

describe("Given every tracked text file", () => {
  const files: Record<string, string> = {}
  for (const path of trackedFiles()) {
    if (SKIPPED_FILES.has(path)) continue
    const text = textOf(path)
    if (text !== undefined) files[path] = text
  }

  it("Then the check looked at the repository, not at nothing", () => {
    expect(Object.keys(files).length).toBeGreaterThan(100)
    expect(Object.keys(files)).toContain("package.json")
  })

  it("Then no value that looks like an AWS identifier or an email address is outside the made-up list", () => {
    // The message names the file and the kind, never the value: a real one must not reach a log.
    expect(problemsIn(files)).toEqual([])
  })

  it("Then every made-up value is still used somewhere, so the list does not grow stale", () => {
    const used = new Set(
      Object.values(files).flatMap(text =>
        identifiersIn(text, true).map(found => found.value)
      )
    )
    expect([...MADE_UP].filter(value => !used.has(value))).toEqual([])
  })
})

describe("Given a value of each shape that is not on the made-up list", () => {
  // Built from pieces, so this file holds no value of any shape itself.
  const SYNTHETIC: [string, string][] = [
    ["a 12-digit number", ["9876", "5432", "1098"].join("")],
    ["an ARN", ["arn", "aws", "iam", "", "1"].join(":") + ":role/x"],
    ["an email address", ["someone", "invented.test"].join("@")],
    ["a key or ID", "E" + "7Q".repeat(6) + "Z"],
    ["a key or ID", ["AKIA", "ABCDEFGH", "JKLMNOPQ"].join("")],
  ]

  it.each(SYNTHETIC)("Then %s is reported", (kind, value) => {
    expect(MADE_UP.has(value)).toBe(false)
    const files = { "sample.md": `A sample: ${value}.` }
    expect(problemsIn(files)).toContain(`sample.md: ${kind}`)
  })

  it("Then the same value is not reported once it is on the made-up list", () => {
    const [value] = [...MADE_UP]
    expect(unlisted(`A sample: ${value}.`)).toEqual([])
  })
})
