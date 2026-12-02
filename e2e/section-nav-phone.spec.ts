// The section bar on phones and tablets (768px and narrower, where the floating menu button shows). It is the post's
// header from the start: at the very top of the screen with its pills on the menu button's row, so no page text shows
// above it and it takes little of the screen. Checked on the stand-in post (e2e/standIn.ts), at five screen sizes, in
// the desktop project by resizing. The last tests build the post as daowolf.com is, with the cookie banner a first
// visit sees above the post: nothing may sit under the menu button while it shows.

import type { Page } from "@playwright/test"
import sharp from "sharp"
import { overlaps, pastRightEdge } from "./checks"
import { expect, settle, test as base } from "./fixtures"
import { isLiveRun, serveStandIn, STAND_IN } from "./standIn"

base.skip(isLiveRun, "this spec builds its own site with the stand-in post")

const test = base.extend<object, { site: string }>({
  site: [
    async ({}, use) => serveStandIn(use),
    { scope: "worker", timeout: 240_000 },
  ],
  baseURL: async ({ site }, use) => use(site),
})

const SIZES = [
  { width: 320, height: 568 },
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 768, height: 1024 },
]
const MAX_HEADER = 120
const INTO_THE_POST = 1200

type Rect = { top: number; bottom: number; left: number; right: number }

const bar = (page: Page) => page.locator(".section-nav")

/** Resolves when the scroll position has stopped moving and the page has drawn twice since. */
async function still(page: Page) {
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

async function open(page: Page) {
  await page.goto(STAND_IN)
  await settle(page)
  await expect(page.locator(".section-nav-pill").first()).toHaveAttribute(
    "aria-current",
    "location"
  )
}

/** Scrolls into the post at once, so the bar is stuck. */
async function stick(page: Page, y = INTO_THE_POST) {
  await page.evaluate(top => window.scrollTo({ top, behavior: "instant" }), y)
  await still(page)
}

const box = (el: Element): Rect => {
  const r = el.getBoundingClientRect()
  return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }
}

/** The menu button's box, and the boxes of the pills you can see in the row (cut to the row's edges). */
async function visiblePills(page: Page) {
  return page.evaluate(() => {
    const r = (el: Element) => el.getBoundingClientRect()
    const scroller = r(document.querySelector(".section-nav-scroll")!)
    const pills = [...document.querySelectorAll(".section-nav-pill")]
      .map(r)
      .filter(p => p.right > scroller.left + 1 && p.left < scroller.right - 1)
      .filter(p => p.bottom > 0 && p.top < window.innerHeight)
      .map(p => ({
        top: p.top,
        bottom: p.bottom,
        left: Math.max(p.left, scroller.left),
        right: Math.min(p.right, scroller.right),
      }))
    const b = r(document.querySelector(".mobile-toggle")!)
    return {
      button: { top: b.top, bottom: b.bottom, left: b.left, right: b.right },
      pills,
    }
  })
}

/** The RGB of one screen pixel. */
async function pixel(page: Page, x: number, y: number) {
  const png = await page.screenshot({ clip: { x, y, width: 1, height: 1 } })
  const { data } = await sharp(png).raw().toBuffer({ resolveWithObject: true })
  return [data[0], data[1], data[2]]
}

for (const size of SIZES) {
  test.describe(`The section bar at ${size.width}x${size.height}`, () => {
    test.beforeEach(async ({ page }, info) => {
      test.skip(
        info.project.name !== "desktop",
        "the sizes run in the desktop project, by resizing"
      )
      await page.setViewportSize(size)
    })

    test("Given the bar is stuck, Then no page shows above it or beside it: it starts at the top and its band reaches both edges", async ({
      page,
    }) => {
      await open(page)
      // Paint everything behind the bar red, so any of it that shows is easy to find
      await page.addStyleTag({ content: ".content { background: red; }" })
      await stick(page)
      const b = await bar(page).evaluate(box)
      expect(b.top).toBeLessThanOrEqual(0.5)
      const xs = [1, Math.round(size.width / 2), size.width - 2]
      const ys = [1, Math.floor(b.bottom) - 3]
      for (const x of xs)
        for (const y of ys) {
          const [r, g, bl] = await pixel(page, x, y)
          // Red behind the bar would show as a strong red; the bar's own background is dark
          expect(r > 200 && g < 60 && bl < 60, `red page at (${x}, ${y})`).toBe(
            false
          )
        }
    })

    test("Given the bar is stuck, Then it takes at most 120px of the screen", async ({
      page,
    }) => {
      await open(page)
      await stick(page)
      const b = await bar(page).evaluate(box)
      expect(b.bottom).toBeLessThanOrEqual(MAX_HEADER)
    })

    test("Given any scroll position, from the top of the post into it, Then the menu button covers none of the pills you can see", async ({
      page,
    }) => {
      await open(page)
      for (let y = 0; y <= 200; y += 10) {
        await stick(page, y)
        const { button, pills } = await visiblePills(page)
        expect(pills.length).toBeGreaterThan(0)
        for (const pill of pills)
          expect(overlaps(button, pill), `scrolled ${y}px`).toBe(false)
      }
      await stick(page)
      const { button, pills } = await visiblePills(page)
      for (const pill of pills) expect(overlaps(button, pill)).toBe(false)
    })

    test("Given a tap on a pill, Then its heading lands just below the bar", async ({
      page,
    }) => {
      await open(page)
      const pill = page.locator(".section-nav-pill").nth(3)
      const id = decodeURIComponent((await pill.getAttribute("href"))!.slice(1))
      await pill.click()
      await still(page)
      const { heading, b } = await page.evaluate(id => {
        const h = document.getElementById(id)!.getBoundingClientRect()
        const n = document
          .querySelector(".section-nav")!
          .getBoundingClientRect()
        return { heading: h.top, b: n.bottom }
      }, id)
      expect(heading).toBeGreaterThanOrEqual(b)
      expect(heading - b).toBeLessThanOrEqual(24)
    })

    test("Given the bar is stuck, Then the menu opens over it", async ({
      page,
    }) => {
      await open(page)
      await stick(page)
      await page.locator(".mobile-toggle").click()
      const sidebar = page.locator("aside.sidebar")
      await expect
        .poll(() => sidebar.evaluate(el => el.getBoundingClientRect().left))
        .toBeGreaterThanOrEqual(-0.5)
      const b = await bar(page).evaluate(box)
      const over = await page.evaluate(
        ({ y }) =>
          document.elementFromPoint(140, y)?.closest("aside.sidebar") !== null,
        { y: Math.round((b.top + b.bottom) / 2) }
      )
      expect(over).toBe(true)
    })

    test("Given more scrolling, Then the progress fill moves", async ({
      page,
    }) => {
      await open(page)
      await stick(page)
      const fill = () =>
        page
          .locator(".section-nav-fill")
          .evaluate(el => el.getBoundingClientRect().width)
      const before = await fill()
      await stick(page, INTO_THE_POST * 2)
      expect(await fill()).toBeGreaterThan(before)
    })

    test("Given the bar is stuck, Then nothing scrolls sideways", async ({
      page,
    }) => {
      await open(page)
      await stick(page)
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth
        )
      ).toBe(true)
      expect(await page.evaluate(pastRightEdge)).toEqual([])
    })

    test("Given the top of the post, Then the bar is already the page's header: at the top, beside the menu button, and it looks the same once stuck", async ({
      page,
    }) => {
      await open(page)
      const look = () =>
        page.evaluate(() => {
          const r = (el: Element) => el.getBoundingClientRect()
          const nav = r(document.querySelector(".section-nav")!)
          return {
            top: nav.top,
            height: nav.height,
            firstPill: r(document.querySelector(".section-nav-pill")!).left,
            button: r(document.querySelector(".mobile-toggle")!).right,
          }
        })
      const top = await look()
      expect(top.top).toBeLessThanOrEqual(0.5)
      expect(top.firstPill).toBeGreaterThanOrEqual(top.button + 8)
      await stick(page)
      const stuck = await look()
      expect(Math.abs(stuck.height - top.height)).toBeLessThanOrEqual(1)
      expect(Math.abs(stuck.firstPill - top.firstPill)).toBeLessThanOrEqual(1)
    })
  })
}

// The same post built as daowolf.com is, with an analytics ID (made up here), so a first visit shows the cookie banner
// at the top of the page (AnalyticsConsent.astro). Only Reject is clicked: Accept loads Google's script, which a local
// build counts as a request to another site (fixtures.ts). Both buttons hide the banner the same way.
const withBanner = base.extend<object, { bannerSite: string }>({
  bannerSite: [
    async ({}, use) => serveStandIn(use, { GA_TRACKING_ID: "G-TEST000000" }),
    { scope: "worker", timeout: 240_000 },
  ],
  baseURL: async ({ bannerSite }, use) => use(bannerSite),
})

const banner = (page: Page) =>
  page.getByRole("region", { name: "Cookie choice" })

async function firstVisit(page: Page) {
  await open(page)
  await expect(banner(page)).toBeVisible()
}

/** Whether the menu button covers any of the cookie banner, with the page at the top. */
async function buttonOverBanner(page: Page) {
  await stick(page, 0)
  const button = await page.locator(".mobile-toggle").evaluate(box)
  return overlaps(button, await banner(page).evaluate(box))
}

for (const size of SIZES) {
  withBanner.describe(
    `The section bar with the cookie banner at ${size.width}x${size.height}`,
    () => {
      withBanner.beforeEach(async ({ page }, info) => {
        withBanner.skip(
          info.project.name !== "desktop",
          "the sizes run in the desktop project, by resizing"
        )
        await page.setViewportSize(size)
      })

      withBanner(
        "Given a first visit, with the banner showing, Then the menu button covers none of it",
        async ({ page }) => {
          await firstVisit(page)
          expect(await buttonOverBanner(page)).toBe(false)
        }
      )

      withBanner(
        "Given the banner showing, Then from the top into the post the menu button covers none of the pills you can see, and the bar sticks at the top",
        async ({ page }) => {
          await firstVisit(page)
          const past = await bar(page).evaluate(
            el => el.getBoundingClientRect().top + window.scrollY + 200
          )
          for (let y = 0; y <= past; y += 20) {
            await stick(page, y)
            const { button, pills } = await visiblePills(page)
            for (const pill of pills)
              expect(overlaps(button, pill), `scrolled ${y}px`).toBe(false)
          }
          await stick(page)
          const { button, pills } = await visiblePills(page)
          expect(pills.length).toBeGreaterThan(0)
          for (const pill of pills) expect(overlaps(button, pill)).toBe(false)
          expect((await bar(page).evaluate(box)).top).toBeLessThanOrEqual(0.5)
        }
      )

      withBanner(
        "Given Reject, Then the banner goes and the bar is the page's header: at the top, beside the menu button",
        async ({ page }) => {
          await firstVisit(page)
          await banner(page).getByRole("button", { name: "Reject" }).click()
          await expect(banner(page)).toBeHidden()
          await stick(page, 0)
          const nav = await bar(page).evaluate(box)
          const pill = await page
            .locator(".section-nav-pill")
            .first()
            .evaluate(box)
          const button = await page.locator(".mobile-toggle").evaluate(box)
          expect(nav.top).toBeLessThanOrEqual(0.5)
          expect(pill.left).toBeGreaterThanOrEqual(button.right + 8)
        }
      )

      withBanner(
        "Given Cookie settings opens the banner again, Then the menu button covers none of it",
        async ({ page }) => {
          await firstVisit(page)
          await banner(page).getByRole("button", { name: "Reject" }).click()
          await page
            .locator("footer")
            .getByRole("link", { name: "Cookie settings" })
            .click()
          await expect(banner(page)).toBeVisible()
          expect(await buttonOverBanner(page)).toBe(false)
        }
      )
    }
  )
}
