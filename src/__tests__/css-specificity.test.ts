/**
 * Obsidian Theme CSS Validation Tests
 *
 * These tests validate CSS styling rules using snapshots to catch
 * unintended changes to critical styling. This approach:
 * - Catches regressions quickly with clear diffs
 * - Avoids brittle string-matching tests
 * - Tests the "contract" of our CSS rather than implementation details
 *
 * Created after a CSS specificity bug where generic link styling
 * overrode button colors, making text unreadable.
 */

import * as fs from "fs"
import * as path from "path"
import { describe, it, expect } from "vitest"

const cssFilePath = path.join(__dirname, "../styles/global.css")
const cssContent = fs.readFileSync(cssFilePath, "utf-8")

/**
 * Extract CSS rules for selectors that START with the given pattern
 * This avoids matching partial selectors inside :not() etc.
 */
function extractRules(pattern: RegExp): string[] {
  const rules: string[] = []
  // Match selectors at start of line or after newline/comma
  const regex = new RegExp(
    `(?:^|[\\n,])\\s*(${pattern.source}[^{]*)\\s*\\{([^}]+)\\}`,
    "gm"
  )
  let match
  while ((match = regex.exec(cssContent)) !== null) {
    const selector = match[1].trim()
    // Skip if this is a partial match inside :not() or similar
    if (selector.startsWith(")")) continue

    const properties = match[2]
      .split(";")
      .map(p => p.trim())
      .filter(p => p)
      .sort()
      .join(";\n  ")
    rules.push(`${selector} {\n  ${properties}\n}`)
  }
  return rules
}

/**
 * Extract CSS custom properties (design tokens) from :root
 */
function extractDesignTokens(): Record<string, string> {
  const tokens: Record<string, string> = {}
  const rootMatch = cssContent.match(/:root\s*\{([^}]+)\}/)
  if (rootMatch) {
    const props = rootMatch[1].match(/--[\w-]+:\s*[^;]+/g) || []
    props.forEach(prop => {
      const [name, value] = prop.split(":").map(s => s.trim())
      tokens[name] = value
    })
  }
  return tokens
}

describe("Obsidian Theme CSS", () => {
  describe("Given the Obsidian Seal design tokens", () => {
    it("Then color palette should match brand specification", () => {
      const tokens = extractDesignTokens()

      // Snapshot the design tokens - any change will be visible in diff
      expect(tokens).toMatchSnapshot("design-tokens")
    })
  })

  describe("Given button styling", () => {
    it("Then button variants should have correct contrast", () => {
      const buttonRules = extractRules(/\.btn[^{,\s]*/)

      // Snapshot all button rules - catches any styling regressions
      expect(buttonRules).toMatchSnapshot("button-styles")
    })
  })

  describe("Given link styling in wrapper", () => {
    it("Then generic links should exclude component-specific link classes", () => {
      // This is the critical rule that caused the bug
      // It should exclude buttons, nav links, social links, etc.
      const genericLinkRules = extractRules(/\.wrapper\s+a[^{]*/)

      expect(genericLinkRules).toMatchSnapshot("generic-link-styles")
    })
  })

  describe("Given navigation styling", () => {
    it("Then nav links should have distinct styling from generic links", () => {
      const navRules = extractRules(/\.nav-link[^{,]*/)

      expect(navRules).toMatchSnapshot("nav-link-styles")
    })
  })

  describe("Given post card styling", () => {
    it("Then post cards and their children should have readable text", () => {
      const postRules = extractRules(/\.post[^{,]*/)

      expect(postRules).toMatchSnapshot("post-card-styles")
    })
  })

  describe("Given the page wrapper", () => {
    it("Then it clips sideways without becoming a scroll container, so sticky elements inside pages still stick", () => {
      const wrapper = cssContent.match(/\n\.wrapper\s*\{([^}]+)\}/)
      expect(wrapper?.[1]).toMatch(/overflow-x:\s*clip;/)
      expect(wrapper?.[1]).not.toMatch(/overflow(-x)?:\s*(hidden|auto|scroll)/)
    })
  })

  describe("Given a sticky element and the fixed menu button", () => {
    it("Then it sticks at the top on wide screens and below the menu button on phones and tablets", () => {
      const root = cssContent.match(/\n:root\s*\{([^}]+)\}/)
      const phoneRoot = cssContent.match(
        /@media \(max-width: 768px\)\s*\{\s*:root\s*\{([^}]+)\}/
      )
      expect(root?.[1]).toMatch(/--sticky-top:\s*0px;/)
      expect(phoneRoot?.[1]).toMatch(/--sticky-top:\s*5rem;/)
    })
  })

  describe("Given social link styling", () => {
    it("Then social links should have distinct styling", () => {
      const socialRules = extractRules(/\.social[^{,]*/)

      expect(socialRules).toMatchSnapshot("social-link-styles")
    })
  })
})
