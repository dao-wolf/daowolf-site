// One short journey per embedded tool: tools.spec.ts and layout.spec.ts run it on whichever page loads the
// tool. Deep journeys stay in each tool's own repo; these check the tool works inside the real site.
// A new tool needs a file here, listed below, or its journey and sticky-bar tests fail and say so.

import { expect, type Locator, type Page } from "@playwright/test"
import aptitudeTraining from "./aptitude-training"
import systemDesignQuest from "./system-design-quest"

export interface ToolJourney {
  /** Waits for the tool's first screen. */
  landed(tool: Locator): Promise<void>
  /** From the first screen: start, answer once and expect feedback. */
  play(tool: Locator, page: Page): Promise<void>
  /** From the first screen, goes to a screen with a sticky bar; "landed" if the first has one, false if none do. */
  sticky: "landed" | false | ((tool: Locator, page: Page) => Promise<void>)
}

export const JOURNEYS: Record<string, ToolJourney> = {
  "aptitude-training": aptitudeTraining,
  "system-design-quest": systemDesignQuest,
}

/** The tool's journey, or a failure saying how to add one. */
export function journeyFor(tool: string): ToolJourney {
  const journey = JOURNEYS[tool]
  if (!journey)
    throw new Error(
      `No journey for ${tool}: add e2e/tools/${tool}.ts and list it in e2e/tools/index.ts`
    )
  return journey
}

/** Waits for the tool's first screen: its journey's `landed`, or for a tool without one, its first button. */
export async function waitForTool(tool: Locator, name: string) {
  const journey = JOURNEYS[name]
  if (journey) await journey.landed(tool)
  else await expect(tool.getByRole("button").first()).toBeVisible()
}
