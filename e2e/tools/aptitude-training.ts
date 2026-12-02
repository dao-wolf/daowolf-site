import { expect } from "@playwright/test"
import type { ToolJourney } from "."
import { expectOnScreen } from "./on-screen"

// Aptitude Training opens on its choice of tests; the clock sticks while you answer a timed test.
const journey: ToolJourney = {
  landed: tool =>
    expect(tool.getByRole("button", { name: /^Mixed sprint/ })).toBeVisible(),

  // The first practice question: answered, then marked with a worked explanation.
  play: async tool => {
    await tool.getByRole("button", { name: /^Mixed sprint/ }).click()
    await tool
      .getByRole("button", { name: "Continue to the worked example" })
      .click()
    await tool.getByRole("button", { name: "Next practice question" }).click()
    await expectOnScreen(tool.locator(".at-prompt"))
    await tool.getByRole("radio").first().check()
    await tool.getByRole("button", { name: "Check answer" }).click()
    await expectOnScreen(tool.getByRole("status"))
    await expect(
      tool.getByRole("region", { name: "How to solve it" })
    ).toBeVisible()
  },

  // Question 1 of the timed sprint, where the clock is.
  sticky: async tool => {
    await tool.getByRole("button", { name: /^Mixed sprint/ }).click()
    await tool
      .getByRole("button", { name: "Continue to the worked example" })
      .click()
    await tool.getByRole("button", { name: "Skip practice" }).click()
    await tool.getByRole("button", { name: "Start" }).click()
    await expect(tool.locator(".at-count")).toHaveText("Question 1 of 50")
    await expectOnScreen(tool.locator(".at-prompt"))
  },
}

export default journey
