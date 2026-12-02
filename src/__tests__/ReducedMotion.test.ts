import { describe, it, expect } from "vitest"
import * as fs from "fs"
import * as path from "path"

// A visitor who asks for reduced motion gets no smooth scrolling on any page (not only on a blog post with the
// section navigation, which first had its own rule).
const css = fs.readFileSync(
  path.join(process.cwd(), "src/styles/global.css"),
  "utf8"
)

describe("Reduced motion in global.css", () => {
  it("Then every page scrolls smoothly by default", () => {
    expect(css).toMatch(/\nhtml \{[^}]*scroll-behavior: smooth;[^}]*\}/)
  })

  it("Then a visitor who asks for reduced motion gets instant jumps, and the rule comes after the default", () => {
    const rule =
      /@media \(prefers-reduced-motion: reduce\) \{\s*html \{\s*scroll-behavior: auto;\s*\}\s*\}/
    expect(css).toMatch(rule)
    expect(css.search(rule)).toBeGreaterThan(
      css.indexOf("scroll-behavior: smooth")
    )
  })

  it("Then the blog post template keeps no rule of its own for it", () => {
    const post = fs.readFileSync(
      path.join(process.cwd(), "src/pages/blog/[...slug].astro"),
      "utf8"
    )
    expect(post).not.toContain("scroll-behavior")
  })
})
