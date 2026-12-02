// What fails today, known and owned by the UI/UX fixes. Each fix PR deletes its entry, and the check proves it.
//   - KNOWN_FAILURES skip a whole check (test.fixme) with its reason.
//   - KNOWN_AXE lists the axe rules a page fails today. The check still runs: any other serious or critical rule
//     fails it, and so does a listed rule that no longer occurs, so an entry can't outlive its fix.
// To see everything fail as it would without this file: E2E_RUN_KNOWN=1 pnpm e2e

import { test } from "./fixtures"

/** Where a check runs: a page, and the tool's version and the screen's width where they matter. */
interface Where {
  check: string
  /** A tool's name (its folder under /tools/) or a site page's name in the spec */
  page: string
  version?: string
  width?: number
}

interface Known {
  check: string
  page: string
  /** Only for this version of the tool; any version without it */
  version?: string
  /** Only at these screen widths; all without it */
  widths?: number[]
  reason: string
}

// None today: Quest 1.2.0 fixed 1.1.1's overflow and sticky bar. Add an entry only with an owner and a fix PR.
const KNOWN_FAILURES: Known[] = []

const LINK_BY_COLOUR =
  'The "Report it on GitHub" link differs from its sentence by colour alone'

const KNOWN_AXE: (Known & { rules: string[] })[] = [
  {
    check: "axe-page",
    page: "system-design-quest",
    rules: ["link-in-text-block"],
    reason: LINK_BY_COLOUR,
  },
  {
    check: "axe-page",
    page: "aptitude-training",
    rules: ["link-in-text-block"],
    reason: LINK_BY_COLOUR,
  },
  {
    check: "axe-page",
    page: "Initiative Playbook",
    rules: ["color-contrast", "label-content-name-mismatch", "list"],
    reason:
      "The playbook's flags fail colour contrast, its buttons' names don't contain their text, and the card decks' lists hold non-list items",
  },
  {
    check: "axe-layout",
    page: "home",
    widths: [390],
    rules: ["aria-prohibited-attr", "color-contrast"],
    reason:
      "The footer fails colour contrast, and the menu button's <label> has a prohibited aria-label",
  },
  {
    check: "axe-layout",
    page: "home",
    widths: [1280],
    rules: ["color-contrast", "label-content-name-mismatch"],
    reason:
      "The footer and the active menu item fail colour contrast, and the LinkedIn link's name doesn't contain its text",
  },
]

const matches = (issue: Known, at: Where) =>
  [
    issue.check === at.check,
    issue.page === at.page,
    issue.version === undefined || issue.version === at.version,
    issue.widths === undefined || issue.widths.includes(at.width ?? 0),
  ].every(Boolean)

/** Inside a test: skips it (test.fixme) if it's a known failure, unless E2E_RUN_KNOWN is set. */
export function fixmeIfKnown(at: Where) {
  const issue = KNOWN_FAILURES.find(known => matches(known, at))
  test.fixme(issue !== undefined && !process.env.E2E_RUN_KNOWN, issue?.reason)
}

/** The axe rules this page is known to fail, noted on the test with the reason; none with E2E_RUN_KNOWN. */
export function knownAxeRules(at: Where): string[] {
  const issue = KNOWN_AXE.find(known => matches(known, at))
  if (!issue || process.env.E2E_RUN_KNOWN) return []
  test
    .info()
    .annotations.push({ type: "known issue", description: issue.reason })
  return issue.rules
}
