// A blog post's section navigation (sketch F: pills for each H2, a progress bar with a dot under each pill, a
// counter), with its script: the highlight, the fill and the counter, and how they follow the scroll position. Also
// the post's reading time and standfirst. They are checked on the stand-in post (src/content/blog/_fixtures/), which
// only a test build renders (e2e/standIn.ts), so the stand-in never reaches dist/.
//
// Phone (390px, Pixel 7) and desktop (1280px) projects run all of it; the desktop project also runs the other
// widths (320, 768 and 1024px) by resizing.

import type { Page } from "@playwright/test"
import { axeContent, expectNoNewProblems } from "./axe"
import { overlaps, pastRightEdge } from "./checks"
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

const POST = STAND_IN
const SECTIONS = 6
const EXTRA_WIDTHS = [1024, 768, 320]

// ---- Helpers --------------------------------------------------------------------------------------------------

const bar = (page: Page) => page.locator(".section-nav")
const pills = (page: Page) => page.locator(".section-nav-pill")
const dots = (page: Page) => page.locator(".section-nav-dot")

/** Resolves when the scroll position has stopped moving (a smooth scroll takes a while). */
async function scrolled(page: Page) {
  await page.evaluate(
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
}

/** Scrolls to a place on the page at once, then waits for the script to catch up. */
async function jumpTo(page: Page, y: number | "end") {
  await page.evaluate(target => {
    const top =
      target === "end"
        ? document.documentElement.scrollHeight
        : (target as number)
    window.scrollTo({ top, behavior: "instant" })
  }, y)
  await scrolled(page)
  await page.evaluate(
    () =>
      new Promise<void>(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )
  )
}

interface State {
  current: number[]
  reached: number[]
  fill: number
  rail: number
  counter: string
  done: boolean
  barTop: number
  barBottom: number
  headingTops: number[]
  scrollY: number
  maxScroll: number
}

/** What the navigation shows now, and where the headings are. */
async function state(page: Page): Promise<State> {
  return page.evaluate(() => {
    const nav = document.querySelector(".section-nav")!
    const rect = nav.getBoundingClientRect()
    const all = <T extends Element>(selector: string) => [
      ...document.querySelectorAll<T>(selector),
    ]
    return {
      current: all(".section-nav-pill").flatMap((el, i) =>
        el.hasAttribute("aria-current") ? [i] : []
      ),
      reached: all(".section-nav-dot").flatMap((el, i) =>
        el.hasAttribute("data-reached") ? [i] : []
      ),
      fill: document
        .querySelector<HTMLElement>(".section-nav-fill")!
        .getBoundingClientRect().width,
      rail: document
        .querySelector<HTMLElement>(".section-nav-rail")!
        .getBoundingClientRect().width,
      counter: document.querySelector(".section-nav-count")!.textContent ?? "",
      done: nav.hasAttribute("data-done"),
      barTop: rect.top,
      barBottom: rect.bottom,
      headingTops: all(".article-content h2").map(
        el => el.getBoundingClientRect().top
      ),
      scrollY: window.scrollY,
      maxScroll: document.documentElement.scrollHeight - window.innerHeight,
    }
  })
}

/** The section the navigation should show, worked out from the headings' positions and the bar. */
function expectedIndex(s: State) {
  const line = s.barBottom + 16 + 8
  if (s.scrollY >= s.maxScroll - 2) return SECTIONS - 1
  let index = 0
  s.headingTops.forEach((top, i) => {
    if (top <= line) index = i
  })
  return index
}

async function open(page: Page) {
  await page.goto(POST)
  await settle(page)
  await expect(pills(page)).toHaveCount(SECTIONS)
  // The script has run once a pill is marked current
  await expect(pills(page).first()).toHaveAttribute("aria-current", "location")
}

// ---- The navigation, at every width ---------------------------------------------------------------------------

function navigationAt(width: number | undefined) {
  test.describe(width ? `at ${width}px` : "at the project's own width", () => {
    test.beforeEach(async ({ page }, info) => {
      if (width) {
        test.skip(
          info.project.name !== "desktop",
          "the other widths run in the desktop project, by resizing"
        )
        await page.setViewportSize({ width, height: 800 })
      }
    })

    test("Given the top of the post, Then the first pill is lit, the bar is empty and the counter starts", async ({
      page,
    }) => {
      await open(page)
      const s = await state(page)
      expect(s.current).toEqual([0])
      expect(s.reached).toEqual([])
      expect(s.fill).toBe(0)
      expect(s.counter).toMatch(/^1 of 6 · \d+ min left$/)
      expect(s.done).toBe(false)
    })

    test("Given the post is scrolled to the top, middle and end and back, Then the right pill is lit and the fill follows", async ({
      page,
    }) => {
      await open(page)
      const max = (await state(page)).maxScroll
      const seen: number[] = []
      let lastFill = 0
      let lastStop = 0
      // Down in steps, then back up: at every stop the lit pill, the reached dots and the fill agree, and the fill
      // only grows while the page scrolls down and only shrinks while it scrolls up
      const stops = [0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1, 0.8, 0.5, 0.2, 0]
      for (const stop of stops) {
        await jumpTo(page, Math.round(max * stop))
        const s = await state(page)
        const index = expectedIndex(s)
        expect(s.current, `at ${stop} of the page`).toEqual([index])
        expect(s.counter.startsWith(`${index + 1} of 6 · `)).toBe(true)
        // A dot is reached once its heading is reached, and never one that is not
        const dotCentres = await page.evaluate(() =>
          [...document.querySelectorAll(".section-nav-dot")].map(el => {
            const box = el.getBoundingClientRect()
            const rail = document
              .querySelector(".section-nav-rail")!
              .getBoundingClientRect()
            return box.left + box.width / 2 - rail.left
          })
        )
        s.reached.forEach(i =>
          expect(dotCentres[i]).toBeLessThanOrEqual(s.fill + 1)
        )
        dotCentres.forEach((centre, i) => {
          if (centre <= s.fill - 1) expect(s.reached).toContain(i)
        })
        if (stop > lastStop)
          expect(s.fill, `fill going down to ${stop}`).toBeGreaterThanOrEqual(
            lastFill
          )
        else
          expect(s.fill, `fill going up to ${stop}`).toBeLessThanOrEqual(
            lastFill
          )
        // Half way down the page it is neither empty nor full
        if (stop === 0.55) {
          expect(s.fill).toBeGreaterThan(0)
          expect(s.fill).toBeLessThan(s.rail)
        }
        lastFill = s.fill
        lastStop = stop
        seen.push(index)
      }
      expect(Math.max(...seen)).toBe(SECTIONS - 1)
      expect(seen.at(-1)).toBe(0)
    })

    test("Given the very end of the page, Then the bar is completely full, every dot is reached and the counter says done", async ({
      page,
    }) => {
      await open(page)
      await jumpTo(page, "end")
      const s = await state(page)
      expect(s.current).toEqual([SECTIONS - 1])
      expect(s.reached).toEqual([0, 1, 2, 3, 4, 5])
      expect(Math.abs(s.fill - s.rail)).toBeLessThanOrEqual(1)
      expect(s.counter).toBe("6 of 6 · done")
      expect(s.done).toBe(true)
      // Scrolling back up takes "done" away again
      await jumpTo(page, 0)
      const top = await state(page)
      expect(top.counter).not.toContain("done")
      expect(top.done).toBe(false)
      expect(top.reached).toEqual([])
    })

    test("Given a click on each pill, Then the heading lands below the bar and its pill lights", async ({
      page,
    }) => {
      await open(page)
      for (let i = 0; i < SECTIONS; i++) {
        // From the other end each time, so every click has to travel
        await jumpTo(page, i % 2 === 0 ? "end" : 0)
        await pills(page).nth(i).click()
        await scrolled(page)
        const s = await state(page)
        const gap = s.headingTops[i] - s.barBottom
        expect(gap, `heading ${i} below the bar`).toBeGreaterThanOrEqual(8)
        // Short of the very end of the page, it lands close under the bar
        if (s.scrollY < s.maxScroll - 2) expect(gap).toBeLessThanOrEqual(40)
        expect(s.current, `pill ${i} lit`).toEqual([i])
        expect(s.reached).toContain(i)
        expect(s.counter.startsWith(`${i + 1} of 6`)).toBe(true)
        expect(new URL(page.url()).hash).not.toBe("")
      }
    })

    test("Given a click on each dot, Then it jumps like its pill: heading below the bar, pill lit, dot reached", async ({
      page,
    }) => {
      await open(page)
      for (let i = 0; i < SECTIONS; i++) {
        await jumpTo(page, i % 2 === 0 ? "end" : 0)
        await dots(page).nth(i).click()
        await scrolled(page)
        const s = await state(page)
        expect(s.headingTops[i] - s.barBottom).toBeGreaterThanOrEqual(8)
        expect(s.current).toEqual([i])
        expect(s.reached).toContain(i)
      }
    })

    test("Given each dot, Then it sits under the centre of its pill, below it, and is no larger than a tap target", async ({
      page,
    }) => {
      await open(page)
      const boxes = await page.evaluate(() =>
        [...document.querySelectorAll(".section-nav-item")].map(item => {
          const pill = item
            .querySelector(".section-nav-pill")!
            .getBoundingClientRect()
          const dot = item
            .querySelector(".section-nav-dot")!
            .getBoundingClientRect()
          const rail = document
            .querySelector(".section-nav-rail")!
            .getBoundingClientRect()
          return {
            offCentre: Math.abs(
              dot.left + dot.width / 2 - (pill.left + pill.width / 2)
            ),
            below: dot.top - pill.bottom,
            onRail: Math.abs(
              dot.top + dot.height / 2 - (rail.top + rail.height / 2)
            ),
          }
        })
      )
      expect(boxes).toHaveLength(SECTIONS)
      for (const box of boxes) {
        expect(box.offCentre).toBeLessThanOrEqual(1)
        expect(box.below).toBeGreaterThanOrEqual(0)
        expect(box.onRail).toBeLessThanOrEqual(1.5)
      }
    })

    test("Given any section, Then its pill is fully in view (the row of pills scrolls to keep it there)", async ({
      page,
    }) => {
      await open(page)
      for (const i of [5, 0, 4, 1, 5, 3]) {
        // The page is scrolled by script, so nothing but the navigation's own script can bring the pill into view
        await page.evaluate(index => {
          const heading = document.querySelectorAll(".article-content h2")[
            index
          ]
          window.scrollTo({
            top: heading.getBoundingClientRect().top + window.scrollY - 120,
            behavior: "instant",
          })
        }, i)
        await expect(pills(page).nth(i)).toHaveAttribute(
          "aria-current",
          "location"
        )
        await expect
          .poll(async () =>
            page.evaluate(index => {
              const pill = document
                .querySelectorAll(".section-nav-pill")
                [index].getBoundingClientRect()
              const view = document
                .querySelector(".section-nav-scroll")!
                .getBoundingClientRect()
              return (
                pill.left >= view.left - 0.5 && pill.right <= view.right + 0.5
              )
            }, i)
          )
          .toBe(true)
      }
    })

    test("Given the sticky bar, Then it sits at the top of the screen, and on a phone the menu button covers none of its pills", async ({
      page,
    }) => {
      await open(page)
      await jumpTo(page, 1200)
      const s = await state(page)
      const narrow = page.viewportSize()!.width <= 768
      expect(Math.abs(s.barTop)).toBeLessThanOrEqual(1)
      const button = await page.locator(".mobile-toggle").boundingBox()
      // The menu button exists exactly when the page is narrow (e2e/section-nav-phone.spec.ts checks the stuck bar there)
      expect(button !== null).toBe(narrow)
      if (narrow && button) {
        const pillBoxes = await pills(page).evaluateAll(els =>
          els.map(el => el.getBoundingClientRect().toJSON())
        )
        const scroller = await page
          .locator(".section-nav-scroll")
          .evaluate(el => el.getBoundingClientRect().toJSON())
        const seen = pillBoxes.filter(
          p => p.right > scroller.left + 1 && p.left < scroller.right - 1
        )
        expect(seen.length).toBeGreaterThan(0)
        for (const p of seen)
          expect(
            overlaps(
              {
                top: p.top,
                bottom: p.bottom,
                left: Math.max(p.left, scroller.left),
                right: Math.min(p.right, scroller.right),
              },
              {
                top: button.y,
                bottom: button.y + button.height,
                left: button.x,
                right: button.x + button.width,
              }
            )
          ).toBe(false)
      }
    })

    test("Given the post, Then nothing reaches past the right edge", async ({
      page,
    }) => {
      await open(page)
      expect(await page.evaluate(pastRightEdge)).toEqual([])
    })

    test("Given the counter, Then it fits in the column, and on a phone (where the bar is the page's header) it is hidden", async ({
      page,
    }) => {
      await open(page)
      const counter = page.locator(".section-nav-count")
      if (page.viewportSize()!.width <= 768) {
        await expect(counter).toBeHidden()
        return
      }
      const box = (await counter.boundingBox())!
      const article = (await page.locator("article.article").boundingBox())!
      expect(box.x + box.width).toBeLessThanOrEqual(
        article.x + article.width + 1
      )
    })
  })
}

test.describe("Section navigation (sketch F)", () => {
  navigationAt(undefined)
  for (const width of EXTRA_WIDTHS) navigationAt(width)
})

// ---- Keyboard, motion, no script, accessibility ---------------------------------------------------------------

test.describe("Section navigation, keyboard and assistive technology", () => {
  test("Given the Tab key, Then the pills are focusable in order with a visible focus, and the dots never are", async ({
    page,
  }) => {
    await open(page)
    await pills(page).first().focus()
    const focused: string[] = []
    for (let i = 0; i < SECTIONS; i++) {
      focused.push(
        await page.evaluate(() => {
          const el = document.activeElement as HTMLElement
          const style = getComputedStyle(el)
          return `${el.className}|${style.outlineStyle}|${style.outlineWidth}|${el.matches(":focus-visible")}`
        })
      )
      await page.keyboard.press("Tab")
    }
    expect(
      focused.every(f =>
        f.split("|")[0].split(" ").includes("section-nav-pill")
      )
    ).toBe(true)
    // A visible outline of at least 2px on each (the keyboard put the focus there)
    for (const f of focused.slice(1)) {
      const [, style, width, visible] = f.split("|")
      expect(style).not.toBe("none")
      expect(parseFloat(width)).toBeGreaterThanOrEqual(2)
      expect(visible).toBe("true")
    }
    // After the sixth pill the focus has left the navigation, without landing on any dot
    const after = await page.evaluate(() => document.activeElement?.className)
    expect(after).not.toContain("section-nav-dot")
    expect(after).not.toContain("section-nav-pill")
  })

  test("Given the script has run, Then the counter shows, except on a phone, where the bar is the page's header", async ({
    page,
  }) => {
    await open(page)
    const counter = page.locator(".section-nav-count")
    if (page.viewportSize()!.width <= 768) await expect(counter).toBeHidden()
    else await expect(counter).toBeVisible()
  })

  test("Given a focused pill at either end of the row, Then its whole focus ring is inside the scroller, not clipped", async ({
    page,
  }) => {
    await open(page)
    for (const index of [0, SECTIONS - 1]) {
      await pills(page).nth(index).focus()
      await page.keyboard.press("Tab")
      await page.keyboard.press("Shift+Tab")
      const { pill, scroller, ring } = await page.evaluate(i => {
        const el = document.querySelectorAll(".section-nav-pill")[i]
        const style = getComputedStyle(el)
        const grow =
          parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset)
        const box = el.getBoundingClientRect()
        const view = document
          .querySelector(".section-nav-scroll")!
          .getBoundingClientRect()
        return {
          pill: box.toJSON(),
          scroller: view.toJSON(),
          ring: grow,
        }
      }, index)
      expect(ring).toBe(4)
      expect(pill.top - ring).toBeGreaterThanOrEqual(scroller.top)
      expect(pill.bottom + ring).toBeLessThanOrEqual(scroller.bottom + 0.5)
      // The first pill sits at the start of the row; the last has been scrolled into view
      if (index === 0)
        expect(pill.left - ring).toBeGreaterThanOrEqual(scroller.left)
      else expect(pill.right + ring).toBeLessThanOrEqual(scroller.right + 0.5)
    }
  })

  test("Given a short screen, Then the bar scrolls away with the page and the lit pill still follows the headings", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 700, height: 400 })
    await open(page)
    expect(await bar(page).evaluate(el => getComputedStyle(el).position)).toBe(
      "static"
    )
    for (const i of [2, 4, 5, 1, 0]) {
      await page.evaluate(index => {
        const heading = document.querySelectorAll(".article-content h2")[index]
        window.scrollTo({
          top: heading.getBoundingClientRect().top + window.scrollY - 20,
          behavior: "instant",
        })
      }, i)
      await scrolled(page)
      await expect(pills(page).nth(i)).toHaveAttribute(
        "aria-current",
        "location"
      )
    }
    // A heading still in the lower half of the screen has not been reached: the bar is not covering the top
    await page.evaluate(() => {
      const heading = document.querySelectorAll(".article-content h2")[3]
      window.scrollTo({
        top: heading.getBoundingClientRect().top + window.scrollY - 150,
        behavior: "instant",
      })
    })
    await scrolled(page)
    await expect(pills(page).nth(2)).toHaveAttribute("aria-current", "location")
  })

  test("Given the normal colours, Then the pill you are on, the fill and the dots reached look different from the rest", async ({
    page,
  }) => {
    await open(page)
    const look = (selector: string, property: string, index: number) =>
      page
        .locator(selector)
        .nth(index)
        .evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), property)
    expect(await look(".section-nav-pill", "border-top-color", 0)).not.toBe(
      await look(".section-nav-pill", "border-top-color", 1)
    )
    await jumpTo(page, "end")
    // Every dot is reached at the end; at the top none is
    const reached = await look(".section-nav-dot", "background-color", 0)
    await jumpTo(page, 0)
    await expect
      .poll(() => look(".section-nav-dot", "background-color", 0))
      .not.toBe(reached)
    expect(await look(".section-nav-fill", "background-image", 0)).toContain(
      "gradient"
    )
  })

  test("Given forced colours, Then the pill you are on and the dots reached still show", async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: "active" })
    await open(page)
    expect(
      await pills(page)
        .first()
        .evaluate(el => getComputedStyle(el).borderTopWidth)
    ).toBe("3px")
    await expect(pills(page).nth(1)).not.toHaveAttribute("aria-current")
    // Every pill has the same thick border, so the pill you are on doesn't change the size of the row
    expect(
      await pills(page)
        .nth(1)
        .evaluate(el => getComputedStyle(el).borderTopWidth)
    ).toBe("3px")
    // The pill you are on has its own border colour, since it can't have a different background
    const border = (i: number) =>
      pills(page)
        .nth(i)
        .evaluate(el => getComputedStyle(el).borderTopColor)
    expect(await border(0)).not.toBe(await border(1))
    await jumpTo(page, "end")
    const colour = (selector: string) =>
      page.evaluate(
        sel => getComputedStyle(document.querySelector(sel)!).backgroundColor,
        selector
      )
    // The dots ease their colour in over a moment, so wait for it
    await expect
      .poll(async () => colour(".section-nav-dot[data-reached]"))
      .toBe(await colour(".section-nav-fill"))
    const fill = await colour(".section-nav-fill")
    const rail = await colour(".section-nav-rail")
    expect(rail).not.toBe(fill)
    // Back at the top, no dot is reached, so every dot has the rail's colour
    await jumpTo(page, 0)
    await expect.poll(async () => colour(".section-nav-dot")).toBe(rail)
  })

  test("Given a click on a pill, Then the address holds clean words: no invisible character, no leading hyphen", async ({
    page,
  }) => {
    await open(page)
    for (let i = 0; i < SECTIONS; i++) {
      await pills(page).nth(i).click()
      const hash = new URL(page.url()).hash
      expect(hash).toMatch(/^#[a-z0-9]+(-[a-z0-9]+)*$/)
      expect(page.url()).not.toContain("%EF%B8%8F")
    }
  })

  test("Given Enter on a focused pill, Then it jumps to the section and lights", async ({
    page,
  }) => {
    await open(page)
    await pills(page).nth(3).focus()
    await page.keyboard.press("Enter")
    await scrolled(page)
    const s = await state(page)
    expect(s.current).toEqual([3])
    expect(s.headingTops[3] - s.barBottom).toBeGreaterThanOrEqual(8)
  })

  test("Given the dots, Then each is hidden from assistive technology and out of the tab order", async ({
    page,
  }) => {
    await open(page)
    await expect(dots(page)).toHaveCount(SECTIONS)
    for (let i = 0; i < SECTIONS; i++) {
      await expect(dots(page).nth(i)).toHaveAttribute("aria-hidden", "true")
      await expect(dots(page).nth(i)).toHaveAttribute("tabindex", "-1")
    }
    // Exactly one pill is "current" for assistive technology at any time
    await expect(page.locator(".section-nav-pill[aria-current]")).toHaveCount(1)
  })

  test("Given reduced motion, Then no page of the site scrolls smoothly; otherwise each does", async ({
    page,
  }) => {
    const behaviour = () =>
      page.evaluate(
        () => getComputedStyle(document.documentElement).scrollBehavior
      )
    await page.emulateMedia({ reducedMotion: "reduce" })
    for (const path of [
      POST,
      "/",
      "/blog/",
      "/blog/category/career/",
      "/privacy/",
    ]) {
      await page.goto(path)
      expect(await behaviour(), `${path} with reduced motion`).toBe("auto")
    }
    await page.emulateMedia({ reducedMotion: "no-preference" })
    for (const path of [POST, "/", "/blog/"]) {
      await page.goto(path)
      expect(await behaviour(), `${path} without a preference`).toBe("smooth")
    }
    // A click on a pill then lands at once, with reduced motion
    await page.emulateMedia({ reducedMotion: "reduce" })
    await open(page)
    await pills(page).nth(4).click()
    await page.evaluate(
      () =>
        new Promise<void>(resolve =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        )
    )
    const s = await state(page)
    expect(s.headingTops[4] - s.barBottom).toBeGreaterThanOrEqual(8)
    expect(s.headingTops[4] - s.barBottom).toBeLessThanOrEqual(40)
  })

  test("Given reduced motion, Then no transition or animation runs inside the navigation", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    await open(page)
    const running = await page.evaluate(() =>
      [...document.querySelectorAll(".section-nav, .section-nav *")].flatMap(
        el => {
          const style = getComputedStyle(el)
          const transition = parseFloat(style.transitionDuration)
          return transition > 0 || style.animationName !== "none"
            ? [el.className]
            : []
        }
      )
    )
    expect(running).toEqual([])
  })

  test("Given the post, Then axe finds no serious problem at the top, scrolled and at the end", async ({
    page,
  }) => {
    await open(page)
    await expectNoNewProblems(axeContent(page))
    await jumpTo(page, 2500)
    await expectNoNewProblems(axeContent(page))
    await jumpTo(page, "end")
    await expectNoNewProblems(axeContent(page))
  })
})

test.describe("Section navigation, when the layout changes under the script", () => {
  test("Given the width changes with a pill lit, Then the row scrolls again to keep that pill in view", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 })
    await open(page)
    const inView = (index: number) =>
      page.evaluate(i => {
        const pill = document
          .querySelectorAll(".section-nav-pill")
          [i].getBoundingClientRect()
        const view = document
          .querySelector(".section-nav-scroll")!
          .getBoundingClientRect()
        return pill.left >= view.left - 0.5 && pill.right <= view.right + 0.5
      }, index)
    // The first section is lit at the top of the page, whatever the width. The row is scrolled away from its pill.
    await page.evaluate(() => {
      document.querySelector(".section-nav-scroll")!.scrollLeft = 9999
    })
    expect(await inView(0)).toBe(false)
    await expect(pills(page).first()).toHaveAttribute(
      "aria-current",
      "location"
    )
    // The width changes, the section does not: the script brings its pill back
    await page.setViewportSize({ width: 380, height: 800 })
    await expect.poll(() => inView(0)).toBe(true)
  })

  test("Given the article grows without any scrolling, Then the bar follows the new layout", async ({
    page,
  }) => {
    await open(page)
    await jumpTo(page, 2500)
    const before = await page
      .locator(".section-nav-pill[aria-current]")
      .getAttribute("data-index")
    // Something opens above the reader, as a fold-out does, and pushes every heading down
    await page.evaluate(() => {
      // Chrome would otherwise keep the same text in view by scrolling, which is a scroll event the script sees
      document.documentElement.style.overflowAnchor = "none"
      const spacer = document.createElement("div")
      spacer.style.height = "3000px"
      document.querySelector(".article-content")!.prepend(spacer)
    })
    await expect
      .poll(() =>
        page
          .locator(".section-nav-pill[aria-current]")
          .getAttribute("data-index")
          .then(Number)
      )
      .toBeLessThan(Number(before))
  })
})

test.describe("Without JavaScript", () => {
  // Reduced motion too: global.css scrolls smoothly, so a jump would still be under way when the test measures.
  test.use({
    javaScriptEnabled: false,
    contextOptions: { reducedMotion: "reduce" },
  })

  test("Given no script, Then the pills still jump to their sections, and the dots sit under them", async ({
    page,
  }) => {
    await page.goto(POST)
    await expect(pills(page)).toHaveCount(SECTIONS)
    await expect(page.locator(".section-nav-pill[aria-current]")).toHaveCount(0)
    await pills(page).nth(2).click()
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(500)
    const heading = await page
      .locator(".article-content h2")
      .nth(2)
      .boundingBox()
    const barBox = (await bar(page).boundingBox())!
    expect(new URL(page.url()).hash).toMatch(/^#.+/)
    expect(heading!.y).toBeGreaterThanOrEqual(barBox.y + barBox.height)
    const offCentre = await page.evaluate(() =>
      [...document.querySelectorAll(".section-nav-item")].map(item => {
        const pill = item
          .querySelector(".section-nav-pill")!
          .getBoundingClientRect()
        const dot = item
          .querySelector(".section-nav-dot")!
          .getBoundingClientRect()
        return Math.abs(dot.left + dot.width / 2 - (pill.left + pill.width / 2))
      })
    )
    offCentre.forEach(d => expect(d).toBeLessThanOrEqual(1))
  })

  test("Given no script, Then the counter is hidden, not a frozen 1 of 6", async ({
    page,
  }) => {
    await page.goto(POST)
    await expect(page.locator(".section-nav-count")).toBeHidden()
    // It still takes its room, so nothing would shift when a script reveals it
    const box = await page.locator(".section-nav-count").boundingBox()
    expect(box!.width).toBeGreaterThan(50)
  })
})

// ---- Reading time and standfirst on the post ------------------------------------------------------------------------

test.describe("Reading time and standfirst", () => {
  test("Given the post, Then the meta line has the date and the reading time, and the standfirst sits under the title", async ({
    page,
  }) => {
    await page.goto(POST)
    await settle(page)
    await expect(page.locator(".article-meta")).toContainText(
      /June 01, 2099\s*·\s*\d+ min read/
    )
    await expect(page.locator(".standfirst")).toContainText(
      "A stand-in standfirst"
    )
    const order = await page.evaluate(() =>
      ["article h1", ".article-meta", ".standfirst", ".article-content"].map(
        selector =>
          document.querySelector(selector)!.getBoundingClientRect().top
      )
    )
    expect([...order].sort((a, b) => a - b)).toEqual(order)
  })

  test("Given the post, Then the counter's minutes match the meta line's reading time", async ({
    page,
  }) => {
    await page.goto(POST)
    await settle(page)
    const minutes = Number(
      (await page.locator(".article-reading-time").textContent())!.match(
        /\d+/
      )![0]
    )
    await expect(page.locator(".section-nav-count")).toHaveText(
      new RegExp(`^1 of 6 · ${minutes} min left$`)
    )
  })
})

test.describe("Section navigation, the pills' emoji", () => {
  test("Given a pill with an emoji, Then a clear gap separates the emoji from its word", async ({
    page,
  }) => {
    await open(page)
    const { gaps, fontSize } = await page.evaluate(() => {
      const all = [...document.querySelectorAll(".section-nav-pill")]
      const gaps = all.map(pill => {
        const emoji = pill.querySelector('[aria-hidden="true"]')
        if (!emoji) return null
        // The first letter of the word after the emoji
        const walker = document.createTreeWalker(pill, NodeFilter.SHOW_TEXT)
        let node: Node | null = walker.nextNode()
        while (
          node &&
          (emoji.contains(node) || !/\S/.test(node.textContent ?? ""))
        )
          node = walker.nextNode()
        const text = node as Text
        const start = text.textContent!.search(/\S/)
        const range = document.createRange()
        range.setStart(text, start)
        range.setEnd(text, start + 1)
        return (
          range.getBoundingClientRect().left -
          emoji.getBoundingClientRect().right
        )
      })
      return { gaps, fontSize: parseFloat(getComputedStyle(all[0]).fontSize) }
    })
    expect(gaps.filter(g => g !== null)).toHaveLength(SECTIONS)
    for (const gap of gaps) expect(gap!).toBeGreaterThanOrEqual(fontSize * 0.25)
  })
})
