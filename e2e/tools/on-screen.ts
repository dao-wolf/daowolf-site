import { expect, type Locator } from "@playwright/test"

/**
 * Expects the element's top on screen, where a person would start reading, once the page has stopped
 * scrolling. Being in the page isn't enough: the site scrolls smoothly, and a tool's own scroll to what it
 * just showed can land short. Allows a pixel for scroll positions that round to whole pixels.
 */
export async function expectOnScreen(element: Locator) {
  let last = Number.NaN
  await expect
    .poll(
      async () => {
        const y = await element.evaluate(() => window.scrollY)
        const still = y === last
        last = y
        return still
      },
      { message: "the page stops scrolling", intervals: [250] }
    )
    .toBe(true)
  const { top, screen } = await element.evaluate(el => ({
    top: el.getBoundingClientRect().top,
    screen: window.innerHeight,
  }))
  expect(top, "its top is on screen").toBeGreaterThanOrEqual(-1)
  expect(top, "its top is on screen").toBeLessThan(screen)
}
