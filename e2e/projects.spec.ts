// The /projects hub: one card per entry in src/data/projects.ts, each opening a working page. The loop runs
// over the data, not the rendered cards, so a missing card fails instead of passing unchecked.

import type { Page } from "@playwright/test"
import { projects } from "../src/data/projects"
import { expect, test } from "./fixtures"
import { toolPages, trimSlash } from "./site"

test("each /projects card opens its project's page", async ({ page }) => {
  const response = await page.goto("/projects/")
  expect(response?.status()).toBe(200)
  const cards = page.locator(".project-card")
  await expect(cards).toHaveCount(projects.length)
  for (const [index, project] of projects.entries()) {
    const card = cards.nth(index)
    await expect(card).toContainText(project.name)
    await card.click()
    await expect(page).toHaveURL(
      url => trimSlash(url.pathname) === trimSlash(project.href)
    )
    // The page's own heading; a tool may add its own inside its element.
    await expect(
      page.getByRole("heading", { level: 1, name: project.name, exact: true })
    ).toBeVisible()
    // A tool's page also runs the tool.
    const tool = toolPages().find(
      ({ path }) => trimSlash(path) === trimSlash(project.href)
    )
    if (tool)
      await expect(
        page.locator(tool.tool).getByRole("button").first()
      ).toBeVisible()
    await page.goBack()
  }
})

// The name's link is stretched over the whole card, so the GitHub link has to sit above it to be clicked.
// A tool's card links GitHub, so a tool in the build whose card has no link fails, and so does a build with
// no tools at all, rather than the test passing with nothing checked.
test("each tool card's GitHub link is clickable, not covered by the card's own link", async ({
  page,
}) => {
  await page.goto("/projects/")
  const cards = page.locator(".project-card")
  const tools = projects.flatMap((project, index) =>
    toolPages().some(({ path }) => trimSlash(path) === trimSlash(project.href))
      ? [{ project, index }]
      : []
  )
  expect(tools.length).toBeGreaterThan(0)
  await expect(page.locator(".project-card a.repo")).toHaveCount(tools.length)
  for (const { project, index } of tools) {
    const link = cards.nth(index).locator("a.repo")
    await expect(link, `${project.name} has a GitHub link`).toBeVisible()
    await link.scrollIntoViewIfNeeded()
    const { x, y, width, height } = (await link.boundingBox())!
    // At least 24px to tap (WCAG 2.2 target size), since everything around it is the card's own link
    expect(height).toBeGreaterThanOrEqual(24)
    // Its middle and all four corners open the repository
    const right = x + width - 1
    const bottom = y + height - 1
    for (const point of [
      [x + width / 2, y + height / 2],
      [x + 1, y + 1],
      [right, y + 1],
      [x + 1, bottom],
      [right, bottom],
    ]) {
      const hit = await page.evaluate(
        ([px, py]) =>
          document.elementFromPoint(px, py)?.closest("a")?.getAttribute("href"),
        point
      )
      expect(hit, `${project.name} at ${point}`).toBe(
        await link.getAttribute("href")
      )
    }
  }
})

// The card lifts to say "this opens the project", so pointing at its GitHub link, which opens somewhere else,
// mustn't lift it.
test("pointing at a GitHub link leaves its card unlit", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a phone has no pointer to hover with")
  await page.goto("/projects/")
  const card = page
    .locator(".project-card", { has: page.locator("a.repo") })
    .first()
  await card.locator("h2 a").hover()
  await expect(card).not.toHaveCSS("transform", "none")
  await card.locator("a.repo").hover()
  await expect(card).toHaveCSS("transform", "none")
})

// What a colour token in global.css works out to, as the browser reports it
const token = (page: Page, name: string) =>
  page.evaluate(name => {
    const probe = document.body.appendChild(document.createElement("i"))
    probe.style.color = `var(${name})`
    const color = getComputedStyle(probe).color
    probe.remove()
    return color
  }, name)

// A tool's version is a fact about it, so it's outlined in grey, unlike the gold status and type. The month it
// was built is in the brand's Antique Gold.
test("a tool's version is outlined in grey, and its build month is gold", async ({
  page,
}) => {
  await page.goto("/projects/")
  const versions = page.locator(".project-card .version")
  const months = page.locator(".project-card .updated")
  expect(await versions.count()).toBeGreaterThan(0)
  expect(await months.count()).toBeGreaterThan(0)
  for (const version of await versions.all()) {
    await expect(version).toHaveCSS(
      "color",
      await token(page, "--text-primary")
    )
    await expect(version).toHaveCSS(
      "border-top-color",
      await token(page, "--text-muted")
    )
  }
  for (const month of await months.all())
    await expect(month).toHaveCSS(
      "color",
      await token(page, "--accent-secondary")
    )
})

// GitHub's logo guidelines allow its mark in white, black, grey or green only, so it stays white when its link
// turns gold.
test("GitHub's mark stays white when its link turns gold", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a phone has no pointer to hover with")
  await page.goto("/projects/")
  const link = page.locator(".project-card a.repo").first()
  await link.hover()
  await expect(link).toHaveCSS("color", await token(page, "--accent-secondary"))
  await expect(link.locator("svg.github")).toHaveCSS(
    "fill",
    await token(page, "--github-mark")
  )
})
