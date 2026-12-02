// The Job Tracker blog post, as built (the real post, so it runs on the normal build and on the deployed site).
// The explainer's paragraph must show exactly once when it is open, with JavaScript on or off.

import { expect, test } from "./fixtures"

const POST = "/blog/agentic-career-os/"
const QUESTION = "Why a script and not the AI?"

// Elements whose own text holds the explainer's question and can be seen right now
const shown = (page: import("@playwright/test").Page) =>
  page.locator(`#why-a-script:visible`)

test("with JavaScript, the explainer is closed, opens once on a click and folds away again", async ({
  page,
}) => {
  await page.goto(POST)
  // The page turns the straight apostrophe into a curly one
  const trigger = page.getByRole("button", {
    name: /^so it.s ordinary code, not an AI$/,
  })
  await expect(trigger).toHaveAttribute("aria-expanded", "false")
  await expect(shown(page)).toHaveCount(0)
  await trigger.click()
  await expect(shown(page)).toHaveCount(1)
  await expect(page.getByText(QUESTION, { exact: true })).toHaveCount(1)
  await expect(page.getByText(QUESTION, { exact: true })).toBeVisible()
  await trigger.click()
  await expect(shown(page)).toHaveCount(0)
})

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false })

  test("the explainer paragraph shows, once, and the stage details can still be opened", async ({
    page,
  }) => {
    await page.goto(POST)
    await expect(shown(page)).toHaveCount(1)
    await expect(page.getByText(QUESTION, { exact: true })).toHaveCount(1)
    await expect(page.getByText(QUESTION, { exact: true })).toBeVisible()
    // By keyboard: a <details> needs no script
    await page.locator("details.fold-out > summary").focus()
    await page.keyboard.press("Enter")
    await expect(page.locator("details.fold-out")).toHaveAttribute("open", "")
  })
})

test("the stage details are closed, and a closed one fetches none of its seven pictures", async ({
  page,
}) => {
  const pictures: string[] = []
  page.on("request", request => {
    if (/\/_astro\/fig-(09|1[0-5])\./.test(request.url()))
      pictures.push(request.url())
  })
  await page.goto(POST)
  await expect(page.locator("details.fold-out")).not.toHaveAttribute("open", "")
  await page.locator("details.fold-out").scrollIntoViewIfNeeded()
  await page.waitForTimeout(500)
  expect(pictures, "fold-out pictures fetched while closed").toEqual([])
})

test("the two tables are drawn as tables: borders, padding, a header row, and they fit a phone", async ({
  page,
}) => {
  await page.goto(POST)
  const tables = page.locator(".article-content table")
  await expect(tables).toHaveCount(2)
  for (let i = 0; i < 2; i++) {
    const table = tables.nth(i)
    await table.scrollIntoViewIfNeeded()
    await expect(table.locator("td").first()).toHaveCSS(
      "border-top-width",
      "1px"
    )
    const pad = await table
      .locator("td")
      .first()
      .evaluate(el => parseFloat(getComputedStyle(el).paddingLeft))
    expect(pad).toBeGreaterThanOrEqual(8)
    await expect(table.locator("th").first()).toHaveCSS("text-align", "left")
    await expect(table.locator("th").first()).not.toHaveCSS(
      "background-color",
      "rgba(0, 0, 0, 0)"
    )
    const width = await table.evaluate(el => el.getBoundingClientRect().right)
    expect(width).toBeLessThanOrEqual(page.viewportSize()!.width)
  }
})

test("on a phone, no word in the tables is split across lines (a hyphenated word may wrap after its hyphen), and each table fits the column", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop",
    "the widths run in the desktop project, by resizing"
  )
  for (const width of [320, 360, 390, 430]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto(POST)
    await page.evaluate(() => document.fonts.ready)
    const result = await page.evaluate(() => {
      const column = document
        .querySelector(".article-content")!
        .getBoundingClientRect()
      const split: string[] = []
      let overflow = 0
      for (const table of document.querySelectorAll(".article-content table")) {
        overflow = Math.max(
          overflow,
          table.getBoundingClientRect().right - column.right
        )
        for (const cell of table.querySelectorAll("th, td")) {
          const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT)
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            for (const m of n.textContent!.matchAll(/\S+/g)) {
              // Each part of a hyphenated word must stay on one line
              let at = m.index!
              for (const part of m[0].split(/(?<=-)/)) {
                const range = document.createRange()
                range.setStart(n, at)
                range.setEnd(n, at + part.length)
                const lines = new Set(
                  [...range.getClientRects()].map(r => Math.round(r.top))
                )
                if (lines.size > 1) split.push(part)
                at += part.length
              }
            }
          }
        }
      }
      return { split, overflow }
    })
    expect(result.split, `${width}px`).toEqual([])
    expect(result.overflow, `${width}px`).toBeLessThanOrEqual(1)
  }
})

test("on a wide screen, the section bar's seven pills fill the row edge to edge, none cut off", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop",
    "the widths run in the desktop project, by resizing"
  )
  // From 769px the menu button is gone; at 768px and below the bar shares its row with the button, and scrolls
  for (const width of [1100, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(POST)
    await page.evaluate(() => document.fonts.ready)
    const row = await page.evaluate(() => {
      const scroller = document.querySelector(".section-nav-scroll")!
      const lane = document
        .querySelector(".section-nav-lane")!
        .getBoundingClientRect()
      const pills = [...document.querySelectorAll(".section-nav-pill")].map(
        el => el.getBoundingClientRect()
      )
      return {
        count: pills.length,
        // The row fits: nothing to scroll sideways
        overflow: scroller.scrollWidth - scroller.clientWidth,
        // The pills reach both ends of the row: no gap left over on either side
        leftGap: pills[0].left - lane.left,
        rightGap: lane.right - pills.at(-1)!.right,
      }
    })
    expect(row.count, `${width}px`).toBe(7)
    expect(row.overflow, `${width}px`).toBeLessThanOrEqual(0)
    expect(Math.abs(row.leftGap), `${width}px left`).toBeLessThanOrEqual(1)
    expect(Math.abs(row.rightGap), `${width}px right`).toBeLessThanOrEqual(1)
  }
})
