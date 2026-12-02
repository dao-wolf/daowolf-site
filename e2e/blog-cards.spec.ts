// The blog's cards: the title link covers the whole card, and a category pill on it opens something else.
// The card lights up (background and title colour) to say "this opens the post", so pointing at a pill, which opens
// something else, must not light it (as on /projects).

import { expect, test } from "./fixtures"

test("pointing at a category pill leaves its card unlit, and pointing at the title lights it", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a phone has no pointer to hover with")
  await page.goto("/blog/")
  const card = page.locator(".post-card").first()
  await expect(card.locator(".post-categories a").first()).toBeVisible()
  const resting = await card.evaluate(
    el => getComputedStyle(el).backgroundColor
  )
  const restingTitle = await card
    .locator(".post-title")
    .evaluate(el => getComputedStyle(el).color)
  await card.locator(".post-link").hover()
  await expect(card).not.toHaveCSS("background-color", resting)
  await expect(card.locator(".post-title")).not.toHaveCSS("color", restingTitle)
  await card.locator(".post-categories a").first().hover()
  await expect(card).toHaveCSS("background-color", resting)
  await expect(card.locator(".post-title")).toHaveCSS("color", restingTitle)
})

test("a click on a category pill opens its category page, not the post", async ({
  page,
}) => {
  await page.goto("/blog/")
  const pill = page.locator(".post-card .post-categories a").first()
  const href = await pill.getAttribute("href")
  await pill.click()
  await expect(page).toHaveURL(url => url.pathname === href)
  await expect(page.locator(".category-header h1")).toBeVisible()
})

// The link's ::after covers the card, so a click on the excerpt lands on the link: no pointer-events check
// can pass for the text itself, so the click goes to the middle of the excerpt's box.
test("a click on a card's text opens its post", async ({ page }) => {
  await page.goto("/blog/")
  const card = page.locator(".post-card").first()
  const href = await card.locator(".post-link").getAttribute("href")
  // mouse.click does not scroll: on a phone the excerpt can start below the first screen (the cookie banner adds height)
  await card.locator(".post-excerpt").scrollIntoViewIfNeeded()
  const box = (await card.locator(".post-excerpt").boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(page).toHaveURL(url => url.pathname === href)
})
