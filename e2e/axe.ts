import AxeBuilder from "@axe-core/playwright"
import { expect, type Page } from "@playwright/test"

/** axe on the page, to narrow with include() and exclude(). */
export const axe = (page: Page) => new AxeBuilder({ page })

/** axe on the page's own content: its main column, without the footer every page shares. */
export const axeContent = (page: Page) =>
  axe(page).include("main").exclude("footer")

/** What axe calls serious or critical: each rule, with a line saying where it fails. */
async function seriousProblems(builder: AxeBuilder) {
  const { violations } = await builder.analyze()
  return violations
    .filter(v => v.impact === "serious" || v.impact === "critical")
    .map(v => {
      const where = v.nodes.map(node => node.target.join(" ")).join(", ")
      return {
        rule: v.id,
        line: `${v.id} (${v.impact}): ${v.help}, at ${where}`,
      }
    })
}

/**
 * Expects no serious or critical axe problems apart from the known rules (known-issues.ts), and every known
 * rule still failing: once its fix lands, the entry has to go.
 */
export async function expectNoNewProblems(
  builder: AxeBuilder,
  known: string[] = []
) {
  const problems = await seriousProblems(builder)
  const unknown = problems.filter(({ rule }) => !known.includes(rule))
  expect
    .soft(
      unknown.map(({ line }) => line),
      "serious or critical axe problems"
    )
    .toEqual([])
  const fixed = known.filter(rule => !problems.some(p => p.rule === rule))
  expect
    .soft(
      fixed,
      "known axe rules that now pass: delete them in known-issues.ts"
    )
    .toEqual([])
}
