// The job tracker page in a browser. The page exists only when src/data/job-search.json does, so this spec
// builds the site with the fictional fixture into a temporary folder and serves that: the fixture never
// reaches dist/. Once the real file lands, the page is also in the normal build.
//
// The key check is "no text over a visual" (Oleg: "make sure that text does not overlay other visuals because
// it's hard to read otherwise"): at four widths and in every state, no text box touches another text box, a
// band, a node, a dot, a bar, the curve, a ring, the shaded zone or a line.

import { preview } from "astro"
import { rmSync } from "node:fs"
import { buildSite, FIXTURE } from "../src/tests/support/buildSite"
import { axeContent, expectNoNewProblems } from "./axe"
import { pastRightEdge } from "./checks"
import { expect, settle, test as base } from "./fixtures"

const test = base.extend<object, { site: string }>({
  site: [
    async ({}, use) => {
      const outDir = buildSite(FIXTURE)
      const server = await preview({
        root: process.cwd(),
        outDir,
        logLevel: "warn",
      })
      await use(`http://localhost:${server.port}`)
      await server.stop()
      rmSync(outDir, { recursive: true, force: true })
    },
    { scope: "worker", timeout: 240_000 },
  ],
  baseURL: async ({ site }, use) => use(site),
})

const PATH = "/job-tracker/"
const STAGES = ["applied", "screening", "interview", "final", "offer"]
const WIDTHS = [1280, 1024, 768, 390]
const PHONE_MAX = 600 // the page's phone breakpoint: Flow is replaced by Bars, wide charts by narrow ones
// The fixture's Applied stage has 9 cards: six show first, then "Show 3 more"
const APPLIED_CARDS = 9

// ---- Measurement, run inside the page (so it must not use anything from this file) ----------------------------
// Returns the text boxes that touch another text box or a drawn shape, and the page's sideways overflow.
function measure() {
  const root = document.querySelector("main")!
  const texts: { parent: Element; r: DOMRect; s: string }[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let node: Node | null; (node = walker.nextNode());) {
    const parent = node.parentElement
    if (
      !node.textContent?.trim() ||
      !parent ||
      parent.closest(".job-sr, .sr, script, style, title, defs, .job-defs")
    )
      continue
    // Text inside a closed <details> (other than its summary) is not drawn, so it is not measured
    if (parent.closest("details:not([open])") && !parent.closest("summary"))
      continue
    const range = document.createRange()
    range.selectNodeContents(node)
    for (const r of range.getClientRects())
      if (r.width > 1 && r.height > 1)
        texts.push({
          parent,
          r,
          s: (node.textContent ?? "").trim().slice(0, 30),
        })
  }
  const visible = (e: Element) => {
    const b = e.getBoundingClientRect()
    return e.getClientRects().length > 0 && b.width + b.height > 0
  }
  const lines = [
    ...root.querySelectorAll(
      ".job-axis, .job-drop, .job-diag, .job-lead, .job-grid-line, .job-guide, .job-rp-mark, .job-rp-axis"
    ),
  ].filter(visible)
  const shapes = [
    ...root.querySelectorAll(
      ".job-band, .job-node, .job-dot, .job-rp-dot, .job-bar rect, .job-curve, .job-ring, .job-shade"
    ),
  ].filter(visible)
  const SHAPE =
    ".job-band, .job-node, .job-dot, .job-rp-dot, .job-bar rect, .job-curve, .job-ring, .job-shade"
  type Box = { left: number; right: number; top: number; bottom: number }
  const hit = (a: Box, b: Box) =>
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
  const shrink = (r: Box, d: number): Box => ({
    left: r.left + d,
    right: r.right - d,
    top: r.top + d,
    bottom: r.bottom - d,
  })
  // A straight line touches a box if any point along it is inside. Horizontal and vertical lines are their own
  // bounding box; a slanted one (the dashed diagonal, a leader) is walked point by point, because its bounding
  // box covers the whole plot.
  const touches = (line: Element, box: Box) => {
    const b = line.getBoundingClientRect()
    if (!hit(box, b)) return false
    if (Math.min(b.width, b.height) < 1) return true
    const g = line as unknown as SVGGeometryElement
    const m = g.getScreenCTM()
    if (!m || typeof g.getTotalLength !== "function") return true
    for (let d = 0, len = g.getTotalLength(); d <= len; d += 1) {
      const p = g.getPointAtLength(d).matrixTransform(m)
      if (
        p.x > box.left &&
        p.x < box.right &&
        p.y > box.top &&
        p.y < box.bottom
      )
        return true
    }
    return false
  }
  const found = new Set<string>()
  for (const t of texts) {
    const box = shrink(t.r, 1)
    // Sample a grid of points in the text box: is a drawn shape under any of them?
    sampling: for (let i = 0; i < 6; i++)
      for (let j = 0; j < 3; j++) {
        const x = box.left + ((box.right - box.left) * (i + 0.5)) / 6
        const y = box.top + ((box.bottom - box.top) * (j + 0.5)) / 3
        const over = document
          .elementsFromPoint(x, y)
          .find(e => e.matches(SHAPE))
        if (over) {
          found.add(`"${t.s}" is over ${over.getAttribute("class")}`)
          break sampling
        }
      }
    for (const line of lines)
      if (touches(line, box))
        found.add(`"${t.s}" crosses ${line.getAttribute("class")}`)
  }
  for (let i = 0; i < texts.length; i++)
    for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i],
        b = texts[j]
      if (
        a.parent === b.parent ||
        a.parent.contains(b.parent) ||
        b.parent.contains(a.parent)
      )
        continue
      if (hit(shrink(a.r, 1.5), shrink(b.r, 1.5)))
        found.add(`"${a.s}" overlaps "${b.s}"`)
    }
  return {
    texts: texts.length,
    shapes: shapes.length,
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    found: [...found],
  }
}

test("no text sits over another text or a band, node, dot, bar, line or shaded zone, at four widths in every state", async ({
  browser,
  site,
}) => {
  test.setTimeout(180_000)
  const problems: string[] = []
  let states = 0
  for (const width of WIDTHS) {
    // A plain desktop-style context at each width: the measurement must not depend on a device profile
    const context = await browser.newContext({
      baseURL: site,
      viewport: { width, height: 900 },
    })
    const page = await context.newPage()
    await page.goto(PATH)
    await settle(page)
    const check = async (state: string) => {
      const r = await page.evaluate(measure)
      states++
      for (const f of r.found) problems.push(`${width}px, ${state}: ${f}`)
      if (r.scrollWidth > r.innerWidth)
        problems.push(
          `${width}px, ${state}: page scrolls sideways (${r.scrollWidth} > ${r.innerWidth})`
        )
      // The measurement must see something, or "no overlaps" proves nothing
      if (r.texts < 50 || r.shapes < 10)
        problems.push(
          `${width}px, ${state}: measured only ${r.texts} text boxes and ${r.shapes} shapes`
        )
    }
    await check("default (Interview, Flow)")
    if (width > PHONE_MAX) {
      await page.locator("label[for=fv-bars]").click()
      await check("Bars view")
      await page.locator("label[for=fv-flow]").click()
    }
    for (const stage of STAGES) {
      await page.locator(`label[for=pl-${stage}]`).click()
      await check(`stage ${stage}`)
    }
    // Back to the Applied stage: page through it, measuring after every tap
    await page.locator("label[for=pl-applied]").click()
    const more = page.locator(".pl-applied [data-more]")
    for (let taps = 0; (await more.isVisible()) && taps < 20; taps++) {
      await more.click()
      await check(`Applied after ${taps + 1} tap${taps ? "s" : ""}`)
    }
    await context.close()
  }
  expect(problems.slice(0, 40), "overlaps and sideways scroll").toEqual([])
  // Every width: default, 5 stages and 1 paging tap; the three wider ones also the Bars view
  expect(states, "states measured").toBe(WIDTHS.length * 7 + 3)
})

test("nothing is cut off at the right edge", async ({ page }) => {
  await page.goto(PATH)
  await settle(page)
  expect(await page.evaluate(pastRightEdge)).toEqual([])
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)
})

// ---- Accessibility -------------------------------------------------------------------------------------------

async function pageAll(page: import("@playwright/test").Page) {
  await page.locator("label[for=pl-applied]").click()
  const more = page.locator(".pl-applied [data-more]")
  for (let taps = 0; (await more.isVisible()) && taps < 20; taps++)
    await more.click()
}

test("the page has no serious or critical accessibility problems (axe)", async ({
  page,
}) => {
  const response = await page.goto(PATH)
  expect(response?.status()).toBe(200)
  await settle(page)
  await expectNoNewProblems(axeContent(page))
})

test("with the Applied stage fully paged there are no serious or critical accessibility problems (axe)", async ({
  page,
}) => {
  await page.goto(PATH)
  await settle(page)
  await pageAll(page)
  await expect(page.locator(".pl-applied .job-card:visible")).toHaveCount(
    APPLIED_CARDS
  )
  await expectNoNewProblems(axeContent(page))
})

test("in the Bars view there are no serious or critical accessibility problems (axe)", async ({
  page,
}) => {
  await page.goto(PATH)
  await settle(page)
  // On a phone Bars is the only view and the switch is hidden
  const switchLabel = page.locator("label[for=fv-bars]")
  if (await switchLabel.isVisible()) await switchLabel.click()
  await expect(page.locator(".job-fv-bars")).toBeVisible()
  await expectNoNewProblems(axeContent(page))
})

// ---- Keyboard ------------------------------------------------------------------------------------------------

test("stages switch by keyboard", async ({ page }) => {
  await page.goto(PATH)
  await settle(page)
  await expect(page.locator("#pl-interview")).toBeChecked()
  await expect(page.locator(".job-panel.pl-interview")).toBeVisible()
  await page.locator("#pl-interview").focus()
  await page.keyboard.press("ArrowRight")
  await expect(page.locator("#pl-final")).toBeChecked()
  await expect(page.locator(".job-panel.pl-final")).toBeVisible()
  await expect(page.locator(".job-panel.pl-interview")).toBeHidden()
  await page.keyboard.press("ArrowLeft")
  await page.keyboard.press("ArrowLeft")
  await expect(page.locator("#pl-screening")).toBeChecked()
  await expect(page.locator(".job-panel.pl-screening")).toBeVisible()
  // The focused stage shows a focus ring on its label
  await expect(page.locator(".job-stages [for=pl-screening]")).toHaveCSS(
    "outline-style",
    "solid"
  )
})

test("Flow and Bars switch by keyboard", async ({ page }) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) <= PHONE_MAX,
    "Bars is the only view on a phone, so there is nothing to switch"
  )
  await page.goto(PATH)
  await settle(page)
  await expect(page.locator(".job-fv-flow")).toBeVisible()
  await expect(page.locator(".job-fv-bars")).toBeHidden()
  await page.locator("#fv-flow").focus()
  await page.keyboard.press("ArrowRight")
  await expect(page.locator("#fv-bars")).toBeChecked()
  await expect(page.locator(".job-fv-bars")).toBeVisible()
  await expect(page.locator(".job-fv-flow")).toBeHidden()
  await expect(page.locator(".job-fv-bars tbody tr")).toHaveCount(10)
  await page.keyboard.press("ArrowLeft")
  await expect(page.locator("#fv-flow")).toBeChecked()
  await expect(page.locator(".job-fv-flow svg.job-flow")).toBeVisible()
})

test("the Show more button works by keyboard and moves focus to the first new card", async ({
  page,
}) => {
  await page.goto(PATH)
  await settle(page)
  await page.locator("#pl-interview").focus()
  await page.keyboard.press("ArrowLeft")
  await page.keyboard.press("ArrowLeft")
  await expect(page.locator("#pl-applied")).toBeChecked()
  const cards = page.locator(".pl-applied .job-card")
  const more = page.locator(".pl-applied [data-more]")
  await expect(page.locator(".pl-applied .job-card:visible")).toHaveCount(6)
  await expect(more).toBeVisible()
  await expect(more).toHaveText(/Show 3 more · 3 left/)
  await expect(page.locator(".pl-applied [data-status]")).toHaveText(
    "Showing 6 of 9"
  )
  await more.focus()
  await page.keyboard.press("Enter")
  await expect(page.locator(".pl-applied .job-card:visible")).toHaveCount(
    APPLIED_CARDS
  )
  await expect(more).toBeHidden()
  await expect(page.locator(".pl-applied [data-status]")).toHaveText(
    "Showing 9 of 9"
  )
  // The seventh card, the first one that was hidden, now has focus
  await expect(cards.nth(6)).toBeFocused()
})

// ---- Without JavaScript --------------------------------------------------------------------------------------

for (const width of [1280, 390]) {
  test(`everything is reachable with JavaScript off, at ${width}px`, async ({
    browser,
    site,
  }) => {
    test.setTimeout(90_000)
    const context = await browser.newContext({
      baseURL: site,
      javaScriptEnabled: false,
      viewport: { width, height: 900 },
    })
    const page = await context.newPage()
    await page.goto(PATH)
    await page.waitForLoadState("networkidle")
    // Stages switch with the radio buttons alone, and every Applied card is there with no paging button
    await expect(page.locator(".job-panel.pl-interview")).toBeVisible()
    await page.locator("label[for=pl-applied]").click()
    await expect(page.locator(".job-panel.pl-applied")).toBeVisible()
    await expect(page.locator(".job-panel.pl-interview")).toBeHidden()
    await expect(page.locator(".pl-applied .job-card:visible")).toHaveCount(
      APPLIED_CARDS
    )
    await expect(page.locator(".pl-applied [data-more]")).toBeHidden()
    await page.locator("label[for=pl-offer]").click()
    await expect(page.locator(".job-panel.pl-offer")).toBeVisible()
    // (The fixture has an offer; vitest covers an empty Offer column)
    await expect(page.locator(".pl-offer .job-card:visible")).toHaveCount(1)
    // Flow and Bars switch with their radio buttons; on a phone Bars is the only view
    if (width > PHONE_MAX) {
      await page.locator("label[for=fv-bars]").click()
      await expect(page.locator(".job-fv-bars")).toBeVisible()
      await expect(page.locator(".job-fv-flow")).toBeHidden()
    } else {
      await expect(page.locator(".job-fv-bars")).toBeVisible()
      await expect(page.locator(".job-fv-flow")).toBeHidden()
    }
    // The wait rows, the reply dots and their numbers are in the page too
    await expect(page.locator(".job-wait-rows")).toBeVisible()
    await expect(
      page.locator(width > PHONE_MAX ? ".job-rp-wide" : ".job-rp-narrow")
    ).toBeVisible()
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      )
    ).toBe(true)
    await context.close()
  })
}

// ---- Reduced motion ------------------------------------------------------------------------------------------

test("with reduced motion nothing is animated or transitioned", async ({
  page,
}) => {
  // Without the preference the bands do fade (0.15s), so the check below can fail
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await page.goto(PATH)
  await settle(page)
  const band = page.locator(".job-band").first()
  await expect(band).toHaveCSS("transition-duration", "0.15s")
  await page.emulateMedia({ reducedMotion: "reduce" })
  await expect(band).toHaveCSS("transition-duration", "0s")
  const animated = await page.evaluate(() =>
    [...document.querySelectorAll("main *")]
      .filter(el => getComputedStyle(el).animationName !== "none")
      .map(el => el.className.toString())
  )
  expect(animated, "elements with a CSS animation").toEqual([])
})

// ---- Words, order and numbers --------------------------------------------------------------------------------

test("nothing a visitor reads says human, median or placeholder", async ({
  page,
}) => {
  await page.goto(PATH)
  await settle(page)
  const words = /human|median|placeholder/i
  const text = await page.locator("main").innerText()
  expect(text).not.toMatch(words)
  // Also what a screen reader or a tooltip says, and the hidden tables
  const hidden = await page.evaluate(() =>
    [
      ...document.querySelectorAll(
        "main [aria-label], main [title], main [data-tip], main .job-sr, main svg title"
      ),
    ].map(
      el =>
        el.getAttribute("aria-label") ??
        el.getAttribute("title") ??
        el.getAttribute("data-tip") ??
        el.textContent ??
        ""
    )
  )
  expect(hidden.length).toBeGreaterThan(10)
  expect(hidden.filter(t => words.test(t))).toEqual([])
})

test("the sections come in order, and each visual has a question, an answer and what it means", async ({
  page,
}) => {
  await page.goto(PATH)
  await settle(page)
  const headings = await page
    .locator("main h1, main h2")
    .evaluateAll(els => els.map(el => el.textContent?.trim()))
  expect(headings).toEqual([
    "Job Tracker",
    "The score",
    "Where does each application stand?",
    "How far did applications get?",
    "Heard nothing. Is it over?",
    "Is a fast reply a bad sign?",
    "Weekly notes",
    "Next stop: January",
  ])
  const sections = page.locator("section.job-viz")
  await expect(sections).toHaveCount(4)
  for (let i = 0; i < 4; i++) {
    const section = sections.nth(i)
    await expect(section.locator(".job-answer")).not.toBeEmpty()
    await expect(section.locator(".job-answer .job-key").first()).toBeVisible()
    await expect(section.locator(".job-means")).toContainText("What it means")
  }
})

test("four score tiles, each explaining itself, in one shape", async ({
  page,
}) => {
  await page.goto(PATH)
  await settle(page)
  const tiles = page.locator(".job-tile")
  await expect(tiles).toHaveCount(4)
  const labels = await tiles.locator("dt").allInnerTexts()
  expect(labels).toEqual([
    "Fastest rejection 🏎️",
    "Slowest first reply 🐌",
    "Slowest rejection 🛤️",
    "Ghosted 👻",
  ])
  for (let i = 0; i < 4; i++) {
    expect(
      (await tiles.nth(i).locator(".job-note-text").innerText()).length
    ).toBeGreaterThan(8)
    await expect(tiles.nth(i).locator(".job-value small")).toHaveCount(1)
  }
  // Sentences are never under 15px
  const smallest = await page
    .locator(".job-note-text, .job-means, .job-def, .job-caveat")
    .evaluateAll(els =>
      Math.min(...els.map(el => parseFloat(getComputedStyle(el).fontSize)))
    )
  expect(smallest).toBeGreaterThanOrEqual(15)
})

// On a phone each tile title keeps its last word beside its emoji and each value keeps number and unit on one line.
// Whatever the numbers are, no tile's text goes past the tile's own padding: every tile at the common phone widths
// and at the breakpoint, with its real value and with a two-digit and a three-digit one ("12 applications",
// "100 applications"), because a longer number is what pushed a value out of its tile.
// 520 is the narrowest width with two tiles on a row, so the tightest a tile gets
const TILE_WIDTHS = [320, 360, 375, 390, 393, 412, 430, 520, 600]
for (const width of TILE_WIDTHS) {
  test(`score tiles hold their text inside the tile, at ${width}px`, async ({
    browser,
    site,
  }) => {
    const context = await browser.newContext({
      baseURL: site,
      viewport: { width, height: 900 },
    })
    const page = await context.newPage()
    await page.goto(PATH)
    await settle(page)
    const measure = (number: string | null) =>
      page.evaluate(number => {
        const tiles = [...document.querySelectorAll(".job-tile")]
        return {
          tiles: tiles.map(t => {
            const value = t.querySelector(".job-value")!
            // Change only the number: the text node before the small unit
            if (number !== null) value.childNodes[0].textContent = `${number} `
            const box = t.getBoundingClientRect()
            const pad = parseFloat(getComputedStyle(t).paddingLeft)
            // The text itself (a range over the content), not the box it sits in: a block stretches to the tile
            const inside = (el: Element) => {
              const range = document.createRange()
              range.selectNodeContents(el)
              const b = range.getBoundingClientRect()
              return (
                b.left >= box.left + pad - 0.5 &&
                b.right <= box.right - pad + 0.5
              )
            }
            // One line: the box is no taller than 1.5 lines (the big number and small unit have different tops)
            const oneLine = (el: Element) =>
              el.getBoundingClientRect().height <=
              parseFloat(getComputedStyle(el).lineHeight) * 1.5
            const end = t.querySelector(".job-tile-end")!
            return {
              what: `${t.querySelector("dt")!.textContent} | ${value.textContent}`,
              scrolls: t.scrollWidth > t.clientWidth,
              titleInside: inside(t.querySelector("dt")!),
              valueInside: inside(value),
              noteInside: inside(t.querySelector(".job-note-text")!),
              endOneLine: oneLine(end),
              valueOneLine: oneLine(value),
              endWhiteSpace: getComputedStyle(end).whiteSpace,
              valueWhiteSpace: getComputedStyle(value).whiteSpace,
            }
          }),
          pageScroll: document.documentElement.scrollWidth - window.innerWidth,
        }
      }, number)
    for (const number of [null, "12", "100"]) {
      const r = await measure(number)
      expect(r.tiles).toHaveLength(4)
      for (const t of r.tiles) {
        const at = `${width}px, ${number ?? "real value"}: ${t.what}`
        expect(t.scrolls, at).toBe(false)
        expect(t.titleInside, at).toBe(true)
        expect(t.valueInside, at).toBe(true)
        expect(t.noteInside, at).toBe(true)
        expect(t.endOneLine, at).toBe(true)
        expect(t.valueOneLine, at).toBe(true)
        expect(t.endWhiteSpace, at).toBe("nowrap")
        expect(t.valueWhiteSpace, at).toBe("nowrap")
      }
      expect(
        r.pageScroll,
        `${width}px, ${number ?? "real value"}`
      ).toBeLessThanOrEqual(0)
    }
    await context.close()
  })
}

// "Heard nothing?": the text beside each row of cells was squeezed to 41px wide between 768px and 1152px, because
// the cells' column took its full width first. At every width each row's text is either at least MIN_WAIT_TEXT wide
// or at most three lines, and no row is wider than its list.
const WAIT_WIDTHS = [375, 768, 900, 1024, 1152, 1280]
const MIN_WAIT_TEXT = 240
for (const width of WAIT_WIDTHS) {
  test(`each "Heard nothing?" row's text has room to read, at ${width}px`, async ({
    browser,
    site,
  }) => {
    const context = await browser.newContext({
      baseURL: site,
      viewport: { width, height: 900 },
    })
    const page = await context.newPage()
    await page.goto(PATH)
    await settle(page)
    const rows = await page.evaluate(() =>
      [...document.querySelectorAll(".job-wait-row")].map(row => {
        const text = row.querySelector(".job-wait-text")!
        const box = text.getBoundingClientRect()
        return {
          what: row.querySelector(".job-wait-label b")!.textContent,
          width: Math.round(box.width),
          lines: box.height / parseFloat(getComputedStyle(text).lineHeight),
          overflow: row.scrollWidth - row.clientWidth,
          listOverflow:
            row.getBoundingClientRect().right -
            row.parentElement!.getBoundingClientRect().right,
        }
      })
    )
    expect(rows.length, `${width}px`).toBeGreaterThan(0)
    for (const r of rows) {
      const at = `${width}px, ${r.what}: ${r.width}px wide, ${r.lines.toFixed(1)} lines`
      expect(r.width >= MIN_WAIT_TEXT || r.lines <= 3.5, at).toBe(true)
      expect(r.overflow, at).toBeLessThanOrEqual(0)
      expect(r.listOverflow, at).toBeLessThanOrEqual(0.5)
    }
    await context.close()
  })
}

test("the closing section is a plain link to LinkedIn, with no booking link", async ({
  page,
}) => {
  await page.goto(PATH)
  const closing = page.locator("#book")
  await expect(
    closing.getByRole("link", { name: "Connect on LinkedIn" })
  ).toHaveAttribute("href", "https://www.linkedin.com/in/daowolf/")
  await expect(closing.locator('a[href*="calendly.com"]')).toHaveCount(0)
})

test("every chart has a text version with its numbers", async ({ page }) => {
  await page.goto(PATH)
  await settle(page)
  // The wait rows carry their numbers as text, the reply dots have a hidden table, and the Bars table is the flow's
  expect(await page.locator("#wait .job-wait-text").count()).toBeGreaterThan(0)
  expect(
    await page.locator("#scatter .job-sr tbody tr").count()
  ).toBeGreaterThan(0)
  expect(await page.locator(".job-fv-bars tbody tr").count()).toBe(10)
  // The visible drawings are not read as text twice
  for (const svg of await page
    .locator("#scatter svg[role=img], #flow svg.job-flow")
    .all())
    await expect(svg).toHaveAttribute("aria-label", /.{20,}/)
})
