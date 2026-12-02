import { expect } from "@playwright/test"
import type { ToolJourney } from "."
import { expectOnScreen } from "./on-screen"

// System Design Quest opens on its quest map; its top bar sticks while you scroll.
const journey: ToolJourney = {
  landed: tool =>
    expect(tool.getByRole("heading", { name: "Your quest map" })).toBeVisible(),

  // The first chapter's first challenge, checked as dealt: whatever the order, the game scores it.
  play: async tool => {
    await tool.getByRole("button", { name: "Play" }).first().click()
    await expectOnScreen(tool.locator(".prompt"))
    await tool.getByRole("button", { name: "Check", exact: true }).click()
    const verdict = tool.locator(".feedback .verdict")
    await expect(verdict).toHaveText(/Right|Partly|Not this time/)
    await expectOnScreen(verdict)
  },

  sticky: "landed",
}

export default journey
