// The analytics banner (ADR 009) in a real browser: nothing reaches Google Analytics until the visitor clicks
// Accept, a choice holds from page to page and tab to tab, "Cookie settings" changes it, and Reject deletes GA's
// cookies. Only a build made with GA_TRACKING_ID has the banner: the deployed site (browser-live.yml), or a local
// check of such a build (README.md). fixtures.ts answers every Google call, so no test counts as a visit.

import type { Page } from "@playwright/test"
import { expect, settle, test } from "./fixtures"

const banner = (page: Page) =>
  page.getByRole("region", { name: "Cookie choice" })

const settings = (page: Page) =>
  page.locator("footer").getByRole("link", { name: "Cookie settings" })

// Opens a page, skipping the test on a build without the banner. It asks the page, not dist/: a manual live
// check builds its pages without GA_TRACKING_ID while daowolf.com has the banner. CI's consent step sets
// CONSENT_REQUIRED, so there a missing banner fails rather than skipping every test green.
async function open(page: Page, path = "/") {
  await page.goto(path)
  const present = await page.locator("#analytics-consent").count()
  if (process.env.CONSENT_REQUIRED) expect(present, "the banner").toBe(1)
  test.skip(present === 0, "this build has no GA_TRACKING_ID, so no banner")
}

// Every request the page makes to Google Analytics from now on (the hosts fixtures.ts answers).
function googleCalls(page: Page) {
  const calls: string[] = []
  page.on("request", request => {
    const { host } = new URL(request.url())
    if (
      /(^|\.)(googletagmanager\.com|google-analytics\.com|analytics\.google\.com)$/.test(
        host
      )
    )
      calls.push(request.url())
  })
  return calls
}

const gaCookies = async (page: Page) =>
  (await page.context().cookies()).filter(c => /^_ga(_|$)/.test(c.name))

// True once the page has turned GA off (gtag's own ga-disable-<ID> switch).
const gaDisabled = (page: Page) =>
  page.evaluate(() =>
    Object.keys(window).some(
      key =>
        key.startsWith("ga-disable-") &&
        (window as unknown as Record<string, unknown>)[key] === true
    )
  )

test("a first visit asks, and Google gets nothing until Accept", async ({
  page,
}) => {
  const calls = googleCalls(page)
  await open(page)
  await expect(banner(page)).toBeVisible()
  await settle(page)
  expect(calls, "requests to Google before an answer").toEqual([])

  await banner(page).getByRole("button", { name: "Accept" }).click()
  await expect(banner(page)).toBeHidden()
  await expect
    .poll(() => calls.some(url => url.includes("/gtag/js?id=")))
    .toBe(true)
  const consent = await page.evaluate(() => {
    const layer = (window as unknown as { dataLayer: ArrayLike<unknown>[] })
      .dataLayer
    return Array.from(layer.find(args => args[0] === "consent") ?? [])
  })
  expect(consent).toEqual([
    "consent",
    "default",
    {
      analytics_storage: "granted",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    },
  ])

  // The answer holds on the next page, which loads GA without asking.
  calls.length = 0
  await page.goto("/privacy/")
  await expect(banner(page)).toBeHidden()
  await expect.poll(() => calls.length).toBeGreaterThan(0)
})

test("Reject holds from page to page, keeps focus in the page, and Google gets nothing", async ({
  page,
}) => {
  const calls = googleCalls(page)
  await open(page)
  await banner(page).getByRole("button", { name: "Reject" }).click()
  await expect(banner(page)).toBeHidden()
  await expect(page.locator("main")).toBeFocused()
  await page.goto("/privacy/")
  await settle(page)
  await expect(banner(page)).toBeHidden()
  expect(calls).toEqual([])
  expect(await gaCookies(page)).toEqual([])
})

test("Cookie settings reopens the banner, and Reject then deletes GA's cookies", async ({
  page,
}) => {
  await open(page)
  await banner(page).getByRole("button", { name: "Accept" }).click()
  // Google's answers are stubbed, so set the cookies GA would: one on this host, one on its domain.
  const url = new URL("/", page.url())
  const domain = url.hostname.includes(".") ? `.${url.hostname}` : url.hostname
  await page.context().addCookies([
    { name: "_ga", value: "GA1.1.1.1", url: url.href },
    { name: "_ga_TEST", value: "GS1.1.1", domain, path: "/" },
  ])
  expect(await gaCookies(page)).toHaveLength(2)

  await settings(page).click()
  await expect(banner(page)).toBeVisible()
  await expect(
    banner(page).getByRole("button", { name: "Accept" })
  ).toBeFocused()
  await banner(page).getByRole("button", { name: "Reject" }).click()
  await expect(banner(page)).toBeHidden()
  await expect(settings(page)).toBeFocused()
  expect(await gaCookies(page)).toEqual([])
  expect(await gaDisabled(page)).toBe(true)
})

test("a Reject in another tab turns GA off in this one", async ({
  page,
  watch,
}) => {
  await open(page)
  await banner(page).getByRole("button", { name: "Accept" }).click()
  expect(await gaDisabled(page)).toBe(false)
  await expect.poll(() => watch.analyticsAnswered).toBeGreaterThan(0)
  const answered = watch.analyticsAnswered

  // The other tab's GA calls must be answered here too, or a run against daowolf.com counts as a visit.
  const other = await page.context().newPage()
  await other.goto("/privacy/")
  await expect.poll(() => watch.analyticsAnswered).toBeGreaterThan(answered)
  await settings(other).click()
  await banner(other).getByRole("button", { name: "Reject" }).click()
  await expect.poll(() => gaDisabled(page)).toBe(true)
  await other.close()
})

test("Global Privacy Control counts as Reject, and Cookie settings can still opt in", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(Navigator.prototype, "globalPrivacyControl", {
      get: () => true,
    })
  )
  const calls = googleCalls(page)
  await open(page)
  await settle(page)
  await expect(banner(page)).toBeHidden()
  expect(calls).toEqual([])
  await settings(page).click()
  await expect(banner(page)).toBeVisible()
})

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false })

  test("there's no banner and nothing goes to Google", async ({ page }) => {
    const calls = googleCalls(page)
    await open(page)
    await page.waitForLoadState("networkidle")
    await expect(banner(page)).toBeHidden()
    expect(calls).toEqual([])
  })
})
