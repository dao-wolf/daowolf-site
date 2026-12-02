import { describe, it, expect } from "vitest"
import * as fs from "fs"
import * as path from "path"

// The Job Tracker's type scale (the page file defines the tokens). A sentence is never smaller than 15px; the 13px
// eyebrow is for uppercase labels and chart ticks only; notes read at 8:1 or better.
const root = process.cwd()
const files = [
  "src/pages/[jobTracker].astro",
  ...fs
    .readdirSync(path.join(root, "src/components/jobtracker"))
    .map(f => `src/components/jobtracker/${f}`),
]
const source = (f: string) => fs.readFileSync(path.join(root, f), "utf-8")
const page = source("src/pages/[jobTracker].astro")
const global = fs.readFileSync(
  path.join(root, "src/styles/global.css"),
  "utf-8"
)
const token = (css: string, name: string) =>
  css.match(new RegExp(`${name}:\\s*([^;]+);`))![1].trim()
const toPx = (v: string) =>
  v.endsWith("rem") ? parseFloat(v) * 16 : parseFloat(v)

describe("Given the Job Tracker's type scale", () => {
  const rule = (css: string, selector: string) => {
    const start = css.indexOf(`\n  ${selector}`)
    expect(start, `no rule ${selector}`).toBeGreaterThan(-1)
    return css.slice(start, css.indexOf("}", start))
  }
  const section = source("src/components/jobtracker/JobSection.astro").split(
    "<style>"
  )[1]

  it("Then a section's answer is normal weight, gold number included", () => {
    expect(rule(section, ".job-answer {")).not.toMatch(
      /font-weight:\s*(700|bold)/
    )
    expect(rule(section, ".job-answer .job-key")).toMatch(
      /font-weight:\s*(inherit|normal|400)/
    )
  })

  it("Then the score line is normal weight too, gold number included", () => {
    const numbers = source("src/components/jobtracker/JobNumbers.astro").split(
      "<style>"
    )[1]
    expect(rule(numbers, ".job-line {")).not.toMatch(
      /font-weight:\s*(700|bold)/
    )
    expect(rule(numbers, ".job-key {")).toMatch(
      /font-weight:\s*(inherit|normal|400)/
    )
  })

  it("Then text inside a card is not capped narrower than the card", () => {
    const css = (f: string) =>
      source(`src/components/jobtracker/${f}`).split("<style>")[1]
    expect(rule(section, ".job-answer {")).not.toMatch(/max-width/)
    expect(
      rule(
        source("src/components/jobtracker/JobNumbers.astro").split(
          "<style>"
        )[1],
        ".job-def {"
      )
    ).not.toMatch(/max-width/)
    expect(rule(css("JobReplies.astro"), ".job-caveat {")).not.toMatch(
      /max-width/
    )
    expect(rule(css("JobWait.astro"), ".job-caveat {")).not.toMatch(/max-width/)
    const flow = rule(css("JobFlow.astro"), ".job-readout,")
    expect(flow).not.toMatch(/max-width/)
    expect(flow).toMatch(/min-height/)
  })

  it("Then what it means fills the card instead of stopping at a fixed width", () => {
    expect(rule(section, ".job-means {")).not.toMatch(/max-width/)
  })

  it("Then the intro is a 20px lead on desktop, set at a measure of 47 characters", () => {
    expect(token(page, "--job-size-lead")).toBe("1.25rem")
    expect(token(page, "--job-measure")).toBe("47ch")
    const desktop = page.slice(page.indexOf("@media (min-width: 769px)"))
    expect(desktop).toMatch(
      /\.job-intro\s*\{[^}]*font-size:\s*var\(--job-size-lead\)/
    )
  })

  it("Then on a phone a tile's last title word and a tile's value do not wrap", () => {
    const numbers = source("src/components/jobtracker/JobNumbers.astro").split(
      "<style>"
    )[1]
    const phone = numbers.slice(numbers.indexOf("@media (max-width: 600px)"))
    expect(phone).toMatch(/@media \(max-width: 600px\)/)
    expect(phone.slice(0, phone.indexOf("}") + 1)).toMatch(
      /\.job-tile-end,\s*\.job-value\s*\{\s*white-space:\s*nowrap/
    )
    // Only on a phone: the rule is not in the unconditional CSS
    expect(numbers.slice(0, numbers.indexOf("@media"))).not.toMatch(
      /white-space:\s*nowrap/
    )
  })

  it("Then no sentence token is under 15px, and the eyebrow is 13px", () => {
    for (const name of ["note", "label", "body", "unit", "answer", "value"])
      expect(toPx(token(page, `--job-size-${name}`))).toBeGreaterThanOrEqual(15)
    expect(toPx(token(page, "--job-size-eyebrow"))).toBe(13)
  })

  it("Then every font size in the page and its components is a token or at least 1rem", () => {
    for (const f of files) {
      const sizes = [...source(f).matchAll(/font-size:\s*([^;]+);/g)].map(m =>
        m[1].trim()
      )
      for (const size of sizes) {
        if (size.startsWith("var(--job-size-")) continue
        const first = parseFloat(size.replace("clamp(", ""))
        expect(first, `${f}: ${size}`).toBeGreaterThanOrEqual(1)
      }
    }
  })

  it("Then the eyebrow size is used only on uppercase labels, ticks, counts of a stage and the key's small print", () => {
    const allowed =
      /(uppercase|letter-spacing)|job-rp-tick|job-stage-sub|job-flow-labels em|job-caption|job-status/
    for (const f of files) {
      const css = source(f).split("<style>")[1] ?? ""
      for (const rule of css.split("}")) {
        if (rule.includes("var(--job-size-eyebrow)"))
          expect(rule, `${f}`).toMatch(allowed)
      }
    }
  })

  it("Then the note colour is at least 8:1 on the card and on the surface", () => {
    const hex = (v: string) =>
      [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16))
    const lin = (c: number) =>
      (c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    const lum = ([r, g, b]: number[]) =>
      0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
    const ratio = (a: number[], b: number[]) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
      return (hi + 0.05) / (lo + 0.05)
    }
    const primary = hex(token(global, "--text-primary"))
    const secondary = hex(token(global, "--text-secondary"))
    // color-mix(in srgb, primary 55%, secondary)
    const note = primary.map((c, i) =>
      Math.round(c * 0.55 + secondary[i] * 0.45)
    )
    expect(token(page, "--job-text-note")).toMatch(
      /color-mix\(in srgb, var\(--text-primary\) 55%, var\(--text-secondary\)\)/
    )
    const surface = hex(token(global, "--bg-secondary"))
    const canvas = hex(token(global, "--bg-primary"))
    // --bg-card is the surface at 80% over the canvas
    const card = surface.map((c, i) => Math.round(c * 0.8 + canvas[i] * 0.2))
    expect(ratio(note, surface)).toBeGreaterThanOrEqual(8)
    expect(ratio(note, card)).toBeGreaterThanOrEqual(8)
  })

  it("Then the jump links are at least 44px tall", () => {
    expect(toPx(token(page, "--job-tap"))).toBeGreaterThanOrEqual(44)
    expect(page).toMatch(/\.job-jump a \{[^}]*min-height: var\(--job-tap\)/)
  })

  it("Then the page adds no hard-coded colour and no inline style", () => {
    for (const f of files) {
      const text = source(f)
      expect(text, f).not.toMatch(/#[0-9a-fA-F]{3,8}\b(?![^<]*<\/)/)
      expect(text, f).not.toMatch(/\bstyle=/)
    }
  })
})
