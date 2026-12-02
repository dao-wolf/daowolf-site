// The summary panel under a post's title: a soft panel with the word "Summary" in gold above the description. It is
// checked on a real post (the normal build, and the deployed site): the colours are the site's tokens, the label's
// gold is not overridden by the site's colour-inherit rule, the text passes AA, and the panel's edge survives
// forced colours.

import type { Page } from "@playwright/test"
import { expect, test } from "./fixtures"

const POST = "/blog/triple-diamond-initiative-playbook/"

/** What a colour token works out to, as the browser reports it (an rgb() or rgba() string). */
const token = (page: Page, name: string, property = "color") =>
  page.evaluate(
    ({ name, property }) => {
      const probe = document.body.appendChild(document.createElement("i"))
      probe.style.setProperty(property, `var(${name})`)
      const value = getComputedStyle(probe).getPropertyValue(property)
      probe.remove()
      return value
    },
    { name, property }
  )

const rgba = (css: string): [number, number, number, number] => {
  const m = css.match(/[\d.]+/g)!.map(Number)
  return [m[0], m[1], m[2], m[3] ?? 1]
}
const over = (top: number[], bottom: number[]) => {
  const a = top[3]
  return [0, 1, 2].map(i => top[i] * a + bottom[i] * (1 - a))
}
const luminance = (c: number[]) => {
  const [r, g, b] = c.map(v => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (fg: number[], bg: number[]) => {
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((a, b) => b - a)
  return (hi + 0.05) / (lo + 0.05)
}

test("the panel and its label use the site's tokens, and the label is gold, not the inherited grey", async ({
  page,
}) => {
  await page.goto(POST)
  const label = page.locator(".standfirst-label")
  const panel = page.locator(".standfirst")
  await expect(label).toHaveText("Summary")
  // The site's `.wrapper p { color: inherit }` beats a plain class; the label's rule must win
  await expect(label).toHaveCSS("color", await token(page, "--antique-gold"))
  await expect(label).toHaveCSS("text-transform", "uppercase")
  await expect(label).toHaveCSS("letter-spacing", "0.96px") // 0.08em of 12px
  expect(await label.evaluate(el => getComputedStyle(el).fontFamily)).toBe(
    await page.evaluate(() =>
      getComputedStyle(document.documentElement)
        .getPropertyValue("--font-mono")
        .trim()
    )
  )
  await expect(panel).toHaveCSS(
    "background-color",
    await token(page, "--surface")
  )
  await expect(panel).toHaveCSS("border-top-width", "1px")
  await expect(panel).toHaveCSS(
    "border-top-color",
    await token(page, "--border-luxury")
  )
  await expect(panel).toHaveCSS("border-top-left-radius", "12px")
  // The description keeps its own size and colour
  await expect(page.locator(".standfirst-text")).toHaveCSS(
    "color",
    await token(page, "--text-secondary")
  )
  await expect(page.locator(".standfirst-text")).toHaveCSS(
    "font-size",
    "19.2px"
  )
})

test("the text and the label pass AA contrast on the panel", async ({
  page,
}) => {
  await page.goto(POST)
  const [panelBg, pageBg] = await Promise.all([
    page
      .locator(".standfirst")
      .evaluate(el => getComputedStyle(el).backgroundColor),
    page.evaluate(
      () => getComputedStyle(document.documentElement).backgroundColor
    ),
  ])
  const ground = over(rgba(panelBg), rgba(pageBg))
  for (const selector of [".standfirst-text", ".standfirst-label"]) {
    const colour = await page
      .locator(selector)
      .evaluate(el => getComputedStyle(el).color)
    expect(
      contrast(rgba(colour).slice(0, 3), ground),
      selector
    ).toBeGreaterThanOrEqual(4.5)
  }
})

test("in forced colours the panel's edge stays visible", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" })
  await page.goto(POST)
  const edge = await page.locator(".standfirst").evaluate(el => {
    const s = getComputedStyle(el)
    return [s.borderTopStyle, s.borderTopWidth, s.borderTopColor]
  })
  expect(edge[0]).toBe("solid")
  expect(edge[1]).toBe("1px")
  // A forced colour is opaque; a transparent edge would not show
  expect(edge[2]).not.toMatch(/rgba\(.*, 0\)|transparent/)
})

test("a screen reader hears the word Summary once, then the description", async ({
  page,
}) => {
  await page.goto(POST)
  await expect(page.locator(".standfirst")).toMatchAriaSnapshot(`
    - paragraph: Summary
    - paragraph: /Why fast pipelines/
  `)
})
