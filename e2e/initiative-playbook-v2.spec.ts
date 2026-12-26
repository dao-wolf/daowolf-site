// The Initiative Playbook v2 page at /initiative-playbook/v2/: the sample initiatives show, and opening one shows
// its drawing. The page's own code is tested where it is built; this checks it works inside the site's layout.

import { expect, settle, test } from "./fixtures"

const PAGE = "/initiative-playbook/v2/"

test("the sample initiatives show, and opening one shows its drawing", async ({
  page,
}) => {
  await page.goto(PAGE)
  await settle(page)

  const rows = page.locator("#initiative-list .ir")
  await expect(rows.first()).toBeVisible()
  expect(await rows.count()).toBeGreaterThan(1)
  await expect(page.getByText("Sample run, not real data")).toBeVisible()
  await expect(page.locator("#one-view")).toBeHidden()

  await rows.first().click()
  await expect(page.locator("#one-view")).toBeVisible()
  await expect(page.locator("#loop-view")).toBeVisible()
  await expect(
    page.locator("#one-view svg, #one-view canvas").first()
  ).toBeAttached()
})
