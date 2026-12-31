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

test("the booking link is there twice, as a plain link that leaves the site safely, and one shows", async ({
  page,
}) => {
  const links = await (await page.request.get(`${PAGE}links.json`)).json()
  const address = new URL(links.booking.url)
  await page.goto(PAGE)
  await settle(page)

  for (const place of ["wide", "phone"]) {
    const link = page.locator(`a#book-${place}`)
    await expect(link).toHaveCount(1)
    await expect(link).toHaveText(links.booking.words)
    await expect(link).toHaveAttribute("rel", "noopener noreferrer")
    const href = new URL((await link.getAttribute("href")) ?? "")
    expect(`${href.origin}${href.pathname}`).toBe(
      `${address.origin}${address.pathname}`
    )
    expect(href.searchParams.get(links.booking.sourceParam)).toBe(
      links.booking.sources[place]
    )
    // A plain link: it opens no frame or script, and has no click code of its own.
    expect(await link.getAttribute("onclick")).toBeNull()
  }
  await expect(page.locator("iframe")).toHaveCount(0)

  // One of the two shows at a time, whatever the width.
  const shown = await page.locator("a.book:visible").count()
  expect(shown).toBe(1)
})
