// The blog page in a browser: the big card for the newest post (for 14 days after its date), the normal cards with
// their category pills, and the category pages. They are checked on the stand-in post (src/content/blog/_fixtures/),
// which only a test build renders (e2e/standIn.ts). The stand-in is dated 1 June 2099: `site` is built three days
// later, so it has the big card; `lateSite` is built 23 days later, when the 14 days are over and it is a normal card.

import type { Page } from "@playwright/test"
import { axeContent, expectNoNewProblems } from "./axe"
import { pastRightEdge } from "./checks"
import { expect, settle, test as base } from "./fixtures"
import { isLiveRun, serveStandIn, STAND_IN } from "./standIn"

// The deployed-site run checks that site, which has no stand-in post
base.skip(isLiveRun, "this spec builds its own site with the stand-in post")

const NOW_INSIDE = "2099-06-04T12:00:00.000Z"
const NOW_AFTER = "2099-06-24T12:00:00.000Z"
const TITLE = "A stand-in post for the blog tests"
const OCTOBER = "A faster pipeline just ships a bad idea faster"

const test = base.extend<object, { site: string; lateSite: string }>({
  site: [
    async ({}, use) => serveStandIn(use, { BLOG_TEST_NOW: NOW_INSIDE }),
    { scope: "worker", timeout: 240_000 },
  ],
  lateSite: [
    async ({}, use) => serveStandIn(use, { BLOG_TEST_NOW: NOW_AFTER }),
    { scope: "worker", timeout: 240_000 },
  ],
  baseURL: async ({ site }, use) => use(site),
})

// The same site, built after the 14 days: the watch in fixtures.ts treats any other address as another site, so
// these tests take it as their own.
const lateTest = test.extend({
  baseURL: async ({ lateSite }, use) => use(lateSite),
})

const featured = (page: Page) => page.locator(".featured-card")
const titles = (page: Page) => page.locator(".post-item .post-title a")

test.describe("Blog page and category pages", () => {
  test("Given a build inside the 14 days, Then the newest post has the big card, which fits and passes axe", async ({
    page,
  }) => {
    await page.goto("/blog/")
    await settle(page)
    await expect(featured(page)).toHaveCount(1)
    await expect(featured(page).locator(".featured-badge")).toHaveText("New")
    await expect(featured(page).locator("h2 a")).toHaveText(TITLE)
    // It is not listed again below, and the older posts are
    const listed = await titles(page).allTextContents()
    expect(listed).not.toContain(TITLE)
    expect(listed).toContain(OCTOBER)
    expect(await page.evaluate(pastRightEdge)).toEqual([])
    await expectNoNewProblems(axeContent(page))
  })

  test("Given the big card, Then its title, button and pills all work", async ({
    page,
  }) => {
    await page.goto("/blog/")
    await featured(page).getByRole("link", { name: "Read the post" }).click()
    await expect(page).toHaveURL(/\/blog\/section-nav-stand-in\/$/)
    await page.goBack()
    await featured(page).getByRole("link", { name: TITLE, exact: true }).click()
    await expect(page).toHaveURL(/\/blog\/section-nav-stand-in\/$/)
    await page.goBack()
    await featured(page).getByRole("link", { name: "AI", exact: true }).click()
    await expect(page).toHaveURL(/\/blog\/category\/ai\/$/)
    await expect(page.locator("main h1")).toHaveText("AI")
    await expect(page.locator(".post-item", { hasText: TITLE })).toHaveCount(1)
  })

  test("Given the keyboard, Then the big card's title, pills and button take focus in that order, each with a visible outline", async ({
    page,
  }) => {
    await page.goto("/blog/")
    await featured(page).locator("h2 a").focus()
    const seen: string[] = []
    for (let i = 0; i < 4; i++) {
      seen.push(
        await page.evaluate(() => {
          const el = document.activeElement as HTMLElement
          const style = getComputedStyle(el)
          return `${el.textContent?.trim()}|${style.outlineStyle}|${parseFloat(style.outlineWidth)}`
        })
      )
      await page.keyboard.press("Tab")
    }
    expect(seen.map(s => s.split("|")[0])).toEqual([
      TITLE,
      "AI",
      "Career",
      "Read the post",
    ])
    // The title was focused by script, so only the three reached by Tab have to show a keyboard focus ring
    for (const entry of seen.slice(1)) {
      const [, style, width] = entry.split("|")
      expect(style, entry).not.toBe("none")
      expect(Number(width), entry).toBeGreaterThanOrEqual(2)
    }
    // The button's name says which post, and starts with its visible words
    await expect(
      featured(page).getByRole("link", { name: `Read the post: ${TITLE}` })
    ).toHaveCount(1)
  })

  test("Given reduced motion, Then the big card's button does not lift when pointed at", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    await page.goto("/blog/")
    const button = featured(page).locator("a.featured-read")
    await button.hover()
    await expect(button).toHaveCSS("transform", "none")
    await page.emulateMedia({ reducedMotion: "no-preference" })
    await page.mouse.move(0, 0)
    await button.hover()
    await expect(button).not.toHaveCSS("transform", "none")
  })

  test("Given the big card, Then its button is compact and ends the pills' row, or sits under the pills on a phone", async ({
    page,
  }) => {
    await page.goto("/blog/")
    await settle(page)
    const card = featured(page)
    const b = (await card.locator("a.featured-read").boundingBox())!
    const p = (await card.locator(".featured-categories").boundingBox())!
    const c = (await card.boundingBox())!
    // Compact, but still a full tap target
    expect(b.height).toBeGreaterThanOrEqual(44)
    expect(b.height).toBeLessThanOrEqual(48)
    if (page.viewportSize()!.width > 600) {
      // On the pills' row, after the pills, at the card's right edge
      const inset = await card.evaluate(el => {
        const s = getComputedStyle(el)
        return parseFloat(s.paddingRight) + parseFloat(s.borderRightWidth)
      })
      expect(
        Math.abs(b.y + b.height / 2 - (p.y + p.height / 2))
      ).toBeLessThanOrEqual(2)
      expect(b.x).toBeGreaterThanOrEqual(p.x + p.width)
      expect(
        Math.abs(c.x + c.width - inset - (b.x + b.width))
      ).toBeLessThanOrEqual(1)
    } else {
      // A phone has no room beside the pills: the button starts its own row under them
      expect(b.y).toBeGreaterThanOrEqual(p.y + p.height)
      expect(Math.abs(b.x - p.x)).toBeLessThanOrEqual(1)
    }
  })

  lateTest(
    "Given a build after the 14 days, Then the post is a normal card with no big card and no badge",
    async ({ page }) => {
      await page.goto("/blog/")
      await settle(page)
      await expect(featured(page)).toHaveCount(0)
      await expect(page.locator(".featured-badge")).toHaveCount(0)
      expect((await titles(page).allTextContents())[0]).toBe(TITLE)
      expect(await page.evaluate(pastRightEdge)).toEqual([])
      await expectNoNewProblems(axeContent(page))
    }
  )

  lateTest(
    "Given a normal card, Then a click anywhere on it opens the post, but a click on a pill opens the category",
    async ({ page }) => {
      await page.goto("/blog/")
      const card = page.locator(".post-item", { hasText: OCTOBER }) // one pill
      // The excerpt is plain text: the title link's stretched area catches the click
      // (a real mouse click at the excerpt's middle: Playwright's own click refuses, because the link's area is on top)
      await card.scrollIntoViewIfNeeded()
      const excerpt = (await card.locator(".post-excerpt").boundingBox())!
      await page.mouse.click(
        excerpt.x + excerpt.width / 2,
        excerpt.y + excerpt.height / 2
      )
      await expect(page).toHaveURL(
        /\/blog\/triple-diamond-initiative-playbook\/$/
      )
      await page.goBack()
      await card.getByRole("link", { name: "Discovery and delivery" }).click()
      await expect(page).toHaveURL(/\/blog\/category\/discovery-delivery\/$/)
    }
  )

  lateTest(
    "Given the keyboard, Then the card link and every pill take focus in order, each with a visible outline",
    async ({ page }) => {
      await page.goto("/blog/")
      const card = page.locator(".post-item").first() // the stand-in: two pills
      await card.locator("a.post-link").focus()
      const seen: string[] = []
      for (let i = 0; i < 3; i++) {
        seen.push(
          await page.evaluate(() => {
            const el = document.activeElement as HTMLElement
            // The title link draws its ring on a stretched ::after, the pills on themselves
            const ring = el.classList.contains("post-link")
              ? getComputedStyle(el, "::after")
              : getComputedStyle(el)
            return `${el.textContent?.trim()}|${ring.outlineStyle}|${parseFloat(ring.outlineWidth)}`
          })
        )
        await page.keyboard.press("Tab")
      }
      expect(seen.map(s => s.split("|")[0])).toEqual([TITLE, "AI", "Career"])
      for (const entry of seen) {
        const [, style, width] = entry.split("|")
        expect(style, entry).not.toBe("none")
        expect(Number(width), entry).toBeGreaterThanOrEqual(2)
      }
    }
  )

  lateTest(
    "Given a category pill, Then it looks like a link: gold, and it underlines on hover",
    async ({ page }) => {
      await page.goto("/blog/")
      const pill = page.locator(".post-categories a").first()
      const before = await pill.evaluate(el => {
        const style = getComputedStyle(el)
        return { bg: style.backgroundColor, line: style.textDecorationLine }
      })
      expect(before.line).toBe("none")
      await pill.hover()
      await expect
        .poll(() =>
          pill.evaluate(el => getComputedStyle(el).textDecorationLine)
        )
        .toBe("underline")
      // The background eases in over a moment, so wait for it
      await expect
        .poll(() => pill.evaluate(el => getComputedStyle(el).backgroundColor))
        .not.toBe(before.bg)
      // The tap height is the Job Tracker pills' 44px
      expect((await pill.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    }
  )

  test("Given a category page, Then it lists its posts, links back, fits and passes axe", async ({
    page,
  }) => {
    await page.goto("/blog/category/career/")
    await settle(page)
    await expect(page.locator("main h1")).toHaveText("Career")
    expect(await titles(page).allTextContents()).toEqual(
      expect.arrayContaining([TITLE, "To New Beginnings"])
    )
    expect(await page.evaluate(pastRightEdge)).toEqual([])
    await expectNoNewProblems(axeContent(page))
    await page.getByRole("link", { name: "← All posts" }).click()
    await expect(page).toHaveURL(/\/blog\/$/)
  })

  test("Given the section navigation pills and the category pills, Then they share one look", async ({
    page,
  }) => {
    const look = (selector: string) =>
      page
        .locator(selector)
        .first()
        .evaluate(el => {
          const s = getComputedStyle(el)
          return [
            s.borderRadius,
            s.minHeight,
            s.fontSize,
            s.borderTopWidth,
          ].join("|")
        })
    await page.goto(STAND_IN)
    const nav = await look(".section-nav-pill")
    await page.goto("/blog/")
    expect(await look(".post-categories a")).toBe(nav)
  })
})
