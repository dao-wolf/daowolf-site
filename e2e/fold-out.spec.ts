// The blog's fold-outs, in a browser, on the stand-in post (src/content/blog/_fixtures/), which only a test build
// renders (e2e/standIn.ts). The block fold-out "Every stage in detail" holds seven stage pictures: it is closed, its
// pictures are not fetched until it is opened, and each picture links to its full-size file.

import type { Page } from "@playwright/test"
import { axeContent, expectNoNewProblems } from "./axe"
import { pastRightEdge } from "./checks"
import { expect, settle, test as base } from "./fixtures"
import { isLiveRun, serveStandIn, STAND_IN } from "./standIn"

// The deployed-site run checks that site, which has no stand-in post
base.skip(isLiveRun, "this spec builds its own site with the stand-in post")

const test = base.extend<object, { site: string }>({
  site: [
    async ({}, use) => serveStandIn(use),
    { scope: "worker", timeout: 240_000 },
  ],
  baseURL: async ({ site }, use) => use(site),
})

const STAGES = 7
const stages = (page: Page) => page.locator("details.fold-out")

async function open(page: Page) {
  await page.goto(STAND_IN)
  await settle(page)
  await expect(stages(page)).toHaveCount(1)
}

/** Scrolls to a place on the page at once. */
const jumpTo = (page: Page, y: number) =>
  page.evaluate(top => window.scrollTo({ top, behavior: "instant" }), y)

/** Resolves when the scroll position has stopped moving. */
const scrolled = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>(resolve => {
        let last = -1
        let same = 0
        const tick = () => {
          same = window.scrollY === last ? same + 1 : 0
          last = window.scrollY
          if (same >= 6) resolve()
          else requestAnimationFrame(tick)
        }
        tick()
      })
  )

test.describe("Fold-outs", () => {
  const trigger = (page: Page) => page.locator(".fold-trigger")
  const panel = (page: Page) => page.locator("#stand-in-explainer")

  test("Given the explainer, Then it is closed, a click folds it out, and a second click folds it away", async ({
    page,
  }) => {
    await open(page)
    await expect(trigger(page)).toHaveAttribute("aria-expanded", "false")
    await expect(panel(page)).toBeHidden()
    await trigger(page).click()
    await expect(trigger(page)).toHaveAttribute("aria-expanded", "true")
    await expect(panel(page)).toBeVisible()
    await expect(panel(page)).toContainText("A stand-in explainer paragraph")
    await expect(panel(page).locator(".fold-out-title")).toHaveText(
      "A stand-in question?"
    )
    await trigger(page).click()
    await expect(trigger(page)).toHaveAttribute("aria-expanded", "false")
    await expect(panel(page)).toBeHidden()
  })

  test("Given the explainer's button, Then the keyboard opens and closes it, and it sits inside a sentence", async ({
    page,
  }) => {
    await open(page)
    await trigger(page).focus()
    await page.keyboard.press("Enter")
    await expect(panel(page)).toBeVisible()
    await page.keyboard.press("Space")
    await expect(panel(page)).toBeHidden()
    // The button is inline: browsers make a button inline-block, which still sits in the line of text
    const display = await trigger(page).evaluate(
      el => getComputedStyle(el).display
    )
    expect(["inline", "inline-block"]).toContain(display)
    const paragraph = await trigger(page).evaluate(
      el => el.closest("p")?.textContent ?? ""
    )
    expect(paragraph).toContain("This stand-in sentence ends with")
    // The panel opens straight after that paragraph
    await trigger(page).click()
    const next = await trigger(page).evaluate(
      el => el.closest("p")?.nextElementSibling?.id
    )
    expect(next).toBe("stand-in-explainer")
  })

  test("Given the phrase near the bottom of the screen, Then opening the explainer brings its paragraph into view", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 700 })
    await open(page)
    // Put the phrase at the very bottom edge, so the paragraph that opens below it starts off screen
    await trigger(page).evaluate(el => {
      const top = el.getBoundingClientRect().top + window.scrollY
      window.scrollTo({
        top: top - (window.innerHeight - 60),
        behavior: "instant",
      })
    })
    await scrolled(page)
    await trigger(page).click()
    await expect(panel(page)).toBeVisible()
    await expect
      .poll(async () =>
        panel(page).evaluate(el => {
          const box = el.getBoundingClientRect()
          return box.top >= 0 && box.bottom <= window.innerHeight + 1
        })
      )
      .toBe(true)
  })

  test("Given a long phrase, Then it wraps over lines like any link, with the underline on each line", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 800 })
    await open(page)
    const lines = await trigger(page).evaluate(el => {
      el.textContent =
        "a long phrase of about ten words that has to wrap over several lines"
      return {
        rects: el.getClientRects().length,
        line: getComputedStyle(el).textDecorationLine,
        border: getComputedStyle(el).borderBottomWidth,
      }
    })
    expect(lines.rects).toBeGreaterThan(1)
    // The underline is the text's own, so it follows each line; a border would sit under the last only
    expect(lines.line).toBe("underline")
    expect(lines.border).toBe("0px")
  })

  test("Given the two fold-outs, Then they have the same look", async ({
    page,
  }) => {
    await open(page)
    await trigger(page).click()
    await stages(page).locator("summary").click()
    const looks = await page.evaluate(() =>
      [
        document.querySelector("#stand-in-explainer")!,
        document.querySelector("details.fold-out")!,
      ].map(el => {
        const style = getComputedStyle(el)
        const title = getComputedStyle(el.querySelector(".fold-out-title")!)
        return [
          style.borderTopColor,
          style.borderLeftColor,
          style.borderLeftWidth,
          style.borderTopLeftRadius,
          style.backgroundColor,
          title.color,
          title.fontSize,
          title.fontWeight,
        ].join(" | ")
      })
    )
    expect(looks[0]).toBe(looks[1])
  })

  test("Given the stage details, Then it is closed, and no picture is fetched until it is opened", async ({
    page,
  }) => {
    const pictures: string[] = []
    page.on("request", request => {
      if (/\/_astro\/stage-.*\.(png|webp|avif)/.test(request.url()))
        pictures.push(request.url())
    })
    await open(page)
    await expect(stages(page)).not.toHaveAttribute("open", "")
    // Scroll past the closed fold-out, so a lazy picture would load if it were going to
    const at = await stages(page).evaluate(
      el => el.getBoundingClientRect().top + window.scrollY
    )
    await jumpTo(page, at - 100)
    await page.waitForTimeout(500)
    expect(pictures, "pictures fetched while closed").toEqual([])
    await stages(page).locator("summary").click()
    await expect(stages(page)).toHaveAttribute("open", "")
    await expect.poll(() => pictures.length).toBeGreaterThan(0)
    // Scrolling through the open fold-out brings in every one of the seven
    for (let i = 0; i < STAGES; i++) {
      await stages(page).locator("figure").nth(i).scrollIntoViewIfNeeded()
      await expect(stages(page).locator("figure img").nth(i)).toHaveJSProperty(
        "complete",
        true
      )
    }
    const widths = await stages(page)
      .locator("figure img")
      .evaluateAll(images =>
        images.map(image => (image as HTMLImageElement).naturalWidth)
      )
    expect(widths).toHaveLength(STAGES)
    widths.forEach(width => expect(width).toBeGreaterThan(0))
  })

  test("Given the open stage details, Then each stage has its picture, caption and note, and the page does not widen", async ({
    page,
  }) => {
    await open(page)
    await stages(page).locator("summary").click()
    for (let i = 0; i < STAGES; i++) {
      const figure = stages(page).locator("figure").nth(i)
      await expect(figure.locator(".fold-stage-caption")).toHaveText(
        `Stage ${i + 1}: stand-in caption`
      )
      await expect(figure.locator(".fold-stage-note")).toHaveText(
        `A short stand-in note for stage ${i + 1}.`
      )
      const box = (await figure.locator("img").boundingBox())!
      const article = (await page.locator("article.article").boundingBox())!
      expect(box.x + box.width).toBeLessThanOrEqual(
        article.x + article.width + 1
      )
    }
    expect(await page.evaluate(pastRightEdge)).toEqual([])
    await expectNoNewProblems(axeContent(page))
  })

  test("Given an open stage, Then its picture opens at full size from a link with a visible hint, by mouse or keyboard", async ({
    page,
  }) => {
    await open(page)
    const links = page.locator("details.fold-out a.fold-stage-link")
    // Closed: the links are not on the page for anyone, nor in the tab order
    await expect(links.first()).toBeHidden()
    await stages(page).locator("summary").click()
    await expect(links).toHaveCount(STAGES)
    const first = links.first()
    await expect(first.locator(".fold-stage-hint")).toBeVisible()
    await expect(first.locator(".fold-stage-hint")).toHaveText("Open full size")
    // The hint is gold and underlined: it reads as a link
    expect(
      await first
        .locator(".fold-stage-hint")
        .evaluate(el => getComputedStyle(el).textDecorationLine)
    ).toBe("underline")
    // By keyboard: focus shows, Enter opens the picture itself
    await first.focus()
    await page.keyboard.press("Tab")
    await page.keyboard.press("Shift+Tab")
    const ring = await first.evaluate(el => {
      const style = getComputedStyle(el)
      return `${el.matches(":focus-visible")}|${style.outlineStyle}|${parseFloat(style.outlineWidth)}`
    })
    expect(ring.split("|")[0]).toBe("true")
    expect(ring.split("|")[1]).not.toBe("none")
    expect(Number(ring.split("|")[2])).toBeGreaterThanOrEqual(2)
    const href = await first.getAttribute("href")
    await page.keyboard.press("Enter")
    await expect(page).toHaveURL(new RegExp(`${href!.replace(/\./g, "\\.")}$`))
    // The file is the full-size picture, wider than the text column
    const natural = await page.evaluate(
      () => (document.images[0] as HTMLImageElement | undefined)?.naturalWidth
    )
    expect(natural).toBe(1060)
    await page.goBack()
    await expect(stages(page).locator("summary")).toBeVisible()
  })

  test("Given the other stages' links, Then each goes to its own full-size file", async ({
    page,
  }) => {
    await open(page)
    await stages(page).locator("summary").click()
    const hrefs = await page
      .locator("details.fold-out a.fold-stage-link")
      .evaluateAll(links => links.map(link => link.getAttribute("href")))
    expect(new Set(hrefs).size).toBe(STAGES)
    for (const href of hrefs) {
      const response = await page.request.get(href!)
      expect(response.status()).toBe(200)
      expect(response.headers()["content-type"]).toContain("image/png")
    }
  })

  test("Given the explainer button, Then its name is its words, without the arrow", async ({
    page,
  }) => {
    await open(page)
    const button = page.getByRole("button", {
      name: "a phrase that opens it",
      exact: true,
    })
    await expect(button).toHaveCount(1)
    await button.click()
    await expect(
      page.getByRole("button", { name: "a phrase that opens it", exact: true })
    ).toHaveAttribute("aria-expanded", "true")
  })

  test("Given a control far above the screen, Then focusing it scrolls it clear of the sticky bar, not under it", async ({
    page,
  }) => {
    await open(page)
    for (const control of [trigger(page), stages(page).locator("summary")]) {
      await page.evaluate(() =>
        window.scrollTo({
          top: document.documentElement.scrollHeight,
          behavior: "instant",
        })
      )
      await scrolled(page)
      await control.focus()
      await scrolled(page)
      const { top, barBottom } = await control.evaluate(el => ({
        top: el.getBoundingClientRect().top,
        barBottom: document
          .querySelector(".section-nav")!
          .getBoundingClientRect().bottom,
      }))
      expect(top, "top of the focused control").toBeGreaterThanOrEqual(
        barBottom - 1
      )
    }
  })

  test("Given both fold-outs open, Then nothing reaches past the right edge and axe finds no serious problem", async ({
    page,
  }) => {
    await open(page)
    await trigger(page).click()
    await stages(page).locator("summary").click()
    expect(await page.evaluate(pastRightEdge)).toEqual([])
    await expectNoNewProblems(axeContent(page))
  })

  test("Given the stage details' summary, Then the keyboard opens and closes it", async ({
    page,
  }) => {
    await open(page)
    const summary = stages(page).locator("summary")
    await summary.focus()
    await page.keyboard.press("Enter")
    await expect(stages(page)).toHaveAttribute("open", "")
    await page.keyboard.press("Space")
    await expect(stages(page)).not.toHaveAttribute("open", "")
  })

  test("Given reduced motion, Then the fold-out runs no transition or animation", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    await open(page)
    const running = await page.evaluate(() =>
      [
        ...document.querySelectorAll(".fold-out, .fold-out *, .fold-trigger"),
      ].flatMap(el =>
        // The arrows are pseudo-elements, which carry the only transitions
        [null, "::before", "::after"].flatMap(pseudo => {
          const style = getComputedStyle(el, pseudo)
          return parseFloat(style.transitionDuration) > 0 ||
            style.animationName !== "none"
            ? [`${el.className}${pseudo ?? ""}`]
            : []
        })
      )
    )
    expect(running).toEqual([])
  })
})

test.describe("Without JavaScript", () => {
  // By keyboard: a <details> needs no script, and the key press brings the summary into view itself (a mouse click
  // on a far-down element timed out about 1 run in 15 under load with scripts off).
  test.use({ javaScriptEnabled: false })

  test("Given no script, Then the explainer paragraph shows, and the phrase is a plain link to it with no button role or state", async ({
    page,
  }) => {
    await page.goto(STAND_IN)
    await expect(page.locator("#stand-in-explainer")).toBeVisible()
    const trigger = page.locator(".fold-trigger")
    await expect(trigger).toHaveAttribute("href", "#stand-in-explainer")
    await expect(trigger).not.toHaveAttribute("role", /./)
    await expect(trigger).not.toHaveAttribute("aria-expanded", /./)
    // No arrow either: it would promise a fold-out that isn't there
    expect(
      await trigger.evaluate(el => getComputedStyle(el, "::after").content)
    ).toBe("none")
  })

  test("Given no script, Then the stage details can still be opened", async ({
    page,
  }) => {
    await page.goto(STAND_IN)
    await page.locator("details.fold-out > summary").focus()
    await page.keyboard.press("Enter")
    await expect(page.locator("details.fold-out")).toHaveAttribute("open", "")
    await expect(page.locator("details.fold-out figure").first()).toBeVisible()
  })
})
