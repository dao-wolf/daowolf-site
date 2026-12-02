// Each embedded tool on its real page, in the built site, at phone and desktop size. The pages come from the
// build (site.ts), so a new tool page is covered as soon as it's built. Every test here also fails on a console
// error, a failed request or a request to another site (fixtures.ts).

import type { JSHandle, Page } from "@playwright/test"
import { axe, axeContent, expectNoNewProblems } from "./axe"
import { deepActiveElement, focusStyles } from "./checks"
import { expect, settle, test } from "./fixtures"
import { knownAxeRules } from "./known-issues"
import { toolPages } from "./site"
import { journeyFor, waitForTool } from "./tools"

// Tab from the top of the page until focus is inside the tool. Its element is the page's active element then.
async function tabIntoTool(page: Page, tool: string) {
  for (let presses = 0; presses < 60; presses++) {
    await page.keyboard.press("Tab")
    const inside = await page.evaluate(
      tag => Boolean(document.activeElement?.closest(tag)),
      tool
    )
    if (inside) return
  }
  throw new Error(`60 presses of Tab never reached <${tool}>`)
}

// The focused element and its focus styles, once any transition has settled.
async function settledFocusStyles(page: Page) {
  const active = await page.evaluateHandle(deepActiveElement)
  if (await active.evaluate(el => el === null))
    throw new Error("Nothing has focus")
  const element = active as JSHandle<Element>
  let styles = await element.evaluate(focusStyles)
  await expect
    .poll(async () => {
      const before = styles
      styles = await element.evaluate(focusStyles)
      return JSON.stringify(styles) === JSON.stringify(before)
    })
    .toBe(true)
  return { element, styles }
}

for (const { path, tool, version } of toolPages()) {
  test.describe(`${tool} ${version} on ${path}`, () => {
    test.beforeEach(async ({ page }) => {
      const response = await page.goto(path)
      expect(response?.status()).toBe(200)
      await waitForTool(page.locator(tool), tool)
      await settle(page)
    })

    test("renders its own content, styled, in place of the no-JavaScript text", async ({
      page,
    }) => {
      const element = page.locator(tool)
      await expect(element).toHaveCount(1)
      // The page's own text inside the element (light DOM) shows only without JavaScript.
      const fallbackShown = await element.evaluate(el =>
        [...el.children].map(child => child.checkVisibility())
      )
      expect(
        fallbackShown.length,
        "the page's no-JavaScript text"
      ).toBeGreaterThan(0)
      expect(fallbackShown, "no-JavaScript text that shows").not.toContain(true)
      expect((await element.boundingBox())?.height).toBeGreaterThan(200)
      const styles = () =>
        element.evaluate(el => {
          const root = el.shadowRoot ?? el
          const links = [...root.querySelectorAll("link[rel=stylesheet]")]
          return {
            count: links.length + root.querySelectorAll("style").length,
            notLoaded: links
              .filter(link => (link as HTMLLinkElement).sheet === null)
              .map(link => (link as HTMLLinkElement).href),
          }
        })
      expect((await styles()).count, "the tool's stylesheets").toBeGreaterThan(
        0
      )
      // A stylesheet inside a shadow root can still be loading once the tool shows, on a slow network.
      await expect
        .poll(async () => (await styles()).notLoaded, {
          message: "stylesheets that didn't load",
        })
        .toEqual([])
    })

    test("a visitor can start, answer once and get feedback", async ({
      page,
    }) => {
      const journey = journeyFor(tool)
      await journey.landed(page.locator(tool))
      await journey.play(page.locator(tool), page)
    })

    test("shows where keyboard focus is", async ({ page }) => {
      await tabIntoTool(page, tool)
      // The first three stops inside the tool: each looks different with focus than after it moves on.
      for (let stop = 1; stop <= 3; stop++) {
        const { element, styles } = await settledFocusStyles(page)
        await page.keyboard.press("Tab")
        expect(await element.evaluate(el => el.isConnected)).toBe(true)
        await expect
          .poll(() => element.evaluate(focusStyles), {
            message: `stop ${stop} (${await element.evaluate(el => el.outerHTML.slice(0, 80))}) shows focus`,
          })
          .not.toEqual(styles)
      }
    })

    test("the tool has no serious or critical accessibility problems (axe)", async ({
      page,
    }) => {
      await journeyFor(tool).landed(page.locator(tool))
      await expectNoNewProblems(axe(page).include(tool))
    })

    test("the page around the tool has none either", async ({ page }) => {
      const known = knownAxeRules({ check: "axe-page", page: tool, version })
      await expectNoNewProblems(axeContent(page).exclude(tool), known)
    })
  })
}
