// The blog's stand-in post, in a browser: it is served by a test build, and has the page's usual parts. The blog
// features that follow (section navigation, fold-outs, the big card) are checked on it in their own specs.

import { expect, test as base } from "./fixtures"
import { isLiveRun, serveStandIn, STAND_IN } from "./standIn"

// The deployed-site run (BASE_URL=https://daowolf.com) checks that site, which has no stand-in post
base.skip(isLiveRun, "this spec builds its own site with the stand-in post")

const test = base.extend<object, { site: string }>({
  site: [
    // Built long after the post's date, so it is a normal card on the blog page (not the 14-day big card), whatever
    // today is
    async ({}, use) =>
      serveStandIn(use, { BLOG_TEST_NOW: "2099-06-24T12:00:00.000Z" }),
    { scope: "worker", timeout: 240_000 },
  ],
  baseURL: async ({ site }, use) => use(site),
})

test("the stand-in post is served by a test build, with its title, date and six sections", async ({
  page,
}) => {
  const response = await page.goto(STAND_IN)
  expect(response?.status()).toBe(200)
  await expect(page.locator("article h1")).toHaveText(
    "A stand-in post for the blog tests"
  )
  await expect(page.locator(".article-meta")).toContainText("June 01, 2099")
  await expect(page.locator(".article-content h2")).toHaveCount(6)
})

test("the stand-in post is listed on the blog page and under its two categories", async ({
  page,
}) => {
  await page.goto("/blog/")
  const card = page
    .locator(".post-item", { hasText: "A stand-in post for the blog tests" })
    .first()
  await expect(card.locator(".post-categories a")).toHaveCount(2)
  for (const [label, slug] of [
    ["AI", "ai"],
    ["Career", "career"],
  ]) {
    await page.goto("/blog/")
    await page
      .locator(".post-item", { hasText: "A stand-in post for the blog tests" })
      .first()
      .locator(".post-categories a", { hasText: label })
      .click()
    await expect(page).toHaveURL(new RegExp(`/blog/category/${slug}/$`))
    await expect(
      page.locator(".post-item", {
        hasText: "A stand-in post for the blog tests",
      })
    ).toHaveCount(1)
  }
})
