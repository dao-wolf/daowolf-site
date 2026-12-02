// Site-wide checks in a real browser: addresses that are out in the world keep working, and the key pages and
// the shared layout have no serious accessibility problems. Every test also fails on a console error, a failed
// request or a request to another site (fixtures.ts).

import { axe, axeContent, expectNoNewProblems } from "./axe"
import { expect, settle, test } from "./fixtures"
import { knownAxeRules } from "./known-issues"
import { installedTools, KEY_PAGES, toolPages, trimSlash } from "./site"

// PERMANENT: the Quest's first address. It must keep opening the game wherever its page lives, as
// Astro's redirect page once it moves (to /projects/system-design-quest).
test("/system-design-quest still opens System Design Quest", async ({
  page,
}) => {
  const quest = toolPages().find(({ tool }) => tool === "system-design-quest")
  expect(quest, "a page in the build loads the Quest").toBeDefined()
  await page.goto("/system-design-quest")
  await expect(page).toHaveURL(
    url => trimSlash(url.pathname) === trimSlash(quest!.path)
  )
  await expect(
    page.locator("system-design-quest").getByRole("button").first()
  ).toBeVisible()
})

// Every tool the site installs (dist/tools/, from scripts/copy-tools.mjs) has a page in the build, so the tool
// tests can't pass by finding no pages.
test("every installed tool has a page in the build", () => {
  const withPages = new Set(toolPages().map(({ tool }) => tool))
  expect(installedTools().length, "tools in dist/tools/").toBeGreaterThan(0)
  expect([...withPages].sort()).toEqual(installedTools())
})

test("the shared layout has no serious or critical accessibility problems (axe)", async ({
  page,
}) => {
  const width = page.viewportSize()?.width
  const known = knownAxeRules({ check: "axe-layout", page: "home", width })
  await page.goto("/")
  await settle(page)
  const layout = axe(page)
    .include("aside.sidebar")
    .include(".mobile-toggle")
    .include("footer")
  await expectNoNewProblems(layout, known)
})

for (const { page: name, path } of KEY_PAGES) {
  test(`${name}'s content has no serious or critical accessibility problems (axe)`, async ({
    page,
  }) => {
    const known = knownAxeRules({ check: "axe-page", page: name })
    const response = await page.goto(path)
    expect(response?.status()).toBe(200)
    await settle(page)
    await expectNoNewProblems(axeContent(page), known)
  })
}
