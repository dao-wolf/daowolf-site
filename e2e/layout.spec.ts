// Layout at four screen widths, on the key pages and every tool page: nothing reaches past the right edge,
// and (where the site shows its fixed menu button) no tool's sticky bar stops under that button.
// The "widths" project runs this file alone, since it sets each width itself.

import type { Locator, Page } from "@playwright/test"
import { overlaps, pastRightEdge, stuckElements } from "./checks"
import { expect, settle, test } from "./fixtures"
import { fixmeIfKnown } from "./known-issues"
import { KEY_PAGES, toolPages } from "./site"
import { JOURNEYS, journeyFor, waitForTool } from "./tools"

const WIDTHS = [320, 375, 390, 768, 1280]
// global.css shows the menu button at 768px and below.
const MENU_WIDTHS = WIDTHS.filter(width => width <= 768)

interface Target {
  /** The page's name in test titles and known-issues.ts: a tool's name on a tool page */
  page: string
  path: string
  tool?: string
  version?: string
}

const TOOL_PAGES: Target[] = toolPages().map(({ path, tool, version }) => ({
  page: tool,
  path,
  tool,
  version,
}))

// Waits until the page is drawn as a visitor sees it: its tool rendered, fonts in, fade-ins done.
async function open(page: Page, { path, tool }: Target) {
  const response = await page.goto(path)
  expect(response?.status()).toBe(200)
  if (tool) await waitForTool(page.locator(tool), tool)
  await settle(page)
}

// The fixed menu button's box; fails if it doesn't show.
async function menuButton(page: Page) {
  const box = await page.locator(".mobile-toggle").boundingBox()
  if (!box) throw new Error("The menu button doesn't show at this width")
  const { x, y, width, height } = box
  return { top: y, right: x + width, bottom: y + height, left: x }
}

// Scrolls the page until the tool's top is above the screen, so its sticky bar has stuck. Waits for the
// scroll to land: the site scrolls smoothly, and checking too early proves nothing. A page too short
// to scroll that far skips the test: that's the page, not the tool.
async function scrollPast(tool: Locator) {
  await tool.evaluate(el =>
    window.scrollTo({
      top: el.getBoundingClientRect().top + window.scrollY + 300,
      behavior: "instant",
    })
  )
  const where = () =>
    tool.evaluate(el => ({
      above: el.getBoundingClientRect().top < 0,
      atEnd:
        Math.ceil(window.scrollY + window.innerHeight) >=
        document.documentElement.scrollHeight,
    }))
  await expect
    .poll(async () => Object.values(await where()).some(Boolean))
    .toBe(true)
  test.skip(
    !(await where()).above,
    "The page is too short to scroll past the tool at this width"
  )
}

for (const width of WIDTHS) {
  test.describe(`at ${width}px`, () => {
    const touch = width < 1024
    test.use({
      viewport: { width, height: 900 },
      isMobile: touch,
      hasTouch: touch,
    })

    for (const target of [...KEY_PAGES, ...TOOL_PAGES]) {
      test(`${target.page} fits the screen, with nothing cut off at the right`, async ({
        page,
      }) => {
        fixmeIfKnown({ check: "overflow", ...target, width })
        await open(page, target)
        expect(await page.evaluate(pastRightEdge)).toEqual([])
        const sideways = await page.evaluate(() => {
          const { scrollWidth, clientWidth } = document.documentElement
          return scrollWidth - clientWidth
        })
        expect(sideways, "how far the page scrolls sideways").toBe(0)
      })
    }
  })
}

for (const width of MENU_WIDTHS) {
  test.describe(`at ${width}px`, () => {
    test.use({
      viewport: { width, height: 900 },
      isMobile: true,
      hasTouch: true,
    })

    // A tool with no journey file still gets this test, which then fails and says how to add one.
    const withSticky = TOOL_PAGES.filter(
      t => JOURNEYS[t.page]?.sticky !== false
    )
    for (const target of withSticky) {
      test(`${target.page}'s sticky bar stops clear of the menu button`, async ({
        page,
      }) => {
        fixmeIfKnown({ check: "sticky", ...target, width })
        const journey = journeyFor(target.page)
        await open(page, target)
        const element = page.locator(target.page)
        await journey.landed(element)
        if (typeof journey.sticky === "function")
          await journey.sticky(element, page)
        const menu = await menuButton(page)
        await scrollPast(element)
        const stuck = await page.evaluate(stuckElements)
        expect(stuck.length, "sticky bars stuck on screen").toBeGreaterThan(0)
        const under = stuck.filter(box => overlaps(box, menu))
        expect(
          under.map(box => box.name),
          "under the menu button"
        ).toEqual([])
      })
    }
  })
}
