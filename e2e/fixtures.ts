// The test every spec uses. For every test, on any page, it records what goes wrong in the browser and fails the
// test on any of it, so each check also covers console errors, failed requests and calls to other sites:
//   - a console error or an uncaught exception;
//   - a request that fails, or a page or file that answers 400 or above;
//   - a request to another site, apart from the site's own third parties below.

import {
  expect,
  test as base,
  type BrowserContext,
  type Page,
  type Request,
} from "@playwright/test"
import { settled } from "./checks"

// The site's fonts, loaded by global.css on every page.
const FONTS = /^fonts\.(googleapis|gstatic)\.com$/
// Google Analytics, on production builds only (Layout.astro). Its calls are always answered here with 204, so
// a test run against daowolf.com never counts as a visit. A local or PR build has no analytics tag, so
// there any call to it counts as a request to another site: a tool mustn't bring its own tracking.
const ANALYTICS =
  /(^|\.)(googletagmanager\.com|google-analytics\.com|analytics\.google\.com)$/
const THIRD_PARTIES = process.env.E2E_LOCAL_BUILD ? [FONTS] : [FONTS, ANALYTICS]

const isWeb = (url: URL) =>
  url.protocol === "http:" || url.protocol === "https:"
const isThirdParty = (host: string) => THIRD_PARTIES.some(re => re.test(host))

// Navigating away cancels requests still under way; that's not a failure.
const failure = (request: Request) => {
  const error = request.failure()?.errorText
  return error === "net::ERR_ABORTED" ? undefined : error
}

interface Watch {
  problems: string[]
  otherSites: string[]
  analyticsAnswered: number
}

// Records what goes wrong in any of the test's tabs (consent.spec.ts opens a second one), for the fixture to
// check once the test is done.
function watchContext(context: BrowserContext, site: string): Watch {
  const watch: Watch = { problems: [], otherSites: [], analyticsAnswered: 0 }
  const problem = (text: string) => watch.problems.push(text)
  context.on("console", message => {
    if (message.type() === "error") problem(`console error: ${message.text()}`)
  })
  context.on("weberror", error => problem(`uncaught: ${error.error().message}`))
  context.on("requestfailed", request => {
    const error = failure(request)
    if (error) problem(`${request.url()} failed: ${error}`)
  })
  context.on("response", response => {
    if (response.status() >= 400)
      problem(`${response.url()} answered ${response.status()}`)
  })
  context.on("request", request => {
    const url = new URL(request.url())
    if (isWeb(url) && url.host !== site && !isThirdParty(url.host))
      watch.otherSites.push(`${request.method()} ${url.origin}${url.pathname}`)
  })
  return watch
}

export const test = base.extend<{ watch: Watch }>({
  watch: [
    async ({ page, baseURL }, use, testInfo) => {
      const context = page.context()
      const watch = watchContext(
        context,
        new URL(baseURL ?? "http://localhost").host
      )
      // On the context, not the page: a tab the test opens itself (consent.spec.ts) would otherwise reach the
      // real GA and count as a visit.
      await context.route(
        url => ANALYTICS.test(url.host),
        route => {
          watch.analyticsAnswered++
          return route.fulfill({ status: 204, body: "" })
        }
      )
      await use(watch)
      const calls = watch.analyticsAnswered
      if (calls > 0)
        testInfo.annotations.push({
          type: "analytics",
          description: `${calls} Google Analytics ${calls === 1 ? "call" : "calls"} answered here, none sent`,
        })
      expect.soft(watch.problems, "console errors, failed requests").toEqual([])
      expect.soft(watch.otherSites, "requests to other sites").toEqual([])
    },
    { auto: true },
  ],
})

/**
 * Waits until the page is as a visitor sees it: no requests for half a second (a page element may fetch its
 * data after loading, as the Playbook does, and later on a deployed site), then checks.ts `settled`.
 */
export async function settle(page: Page) {
  await page.waitForLoadState("networkidle")
  await page.evaluate(settled)
}

export { expect }
