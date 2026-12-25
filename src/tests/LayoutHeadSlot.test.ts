import { describe, it, expect } from "vitest"
import { experimental_AstroContainer as AstroContainer } from "astro/container"
// tsc does not know .astro files, but `astro check` does: ts-ignore holds for both (ts-expect-error fails in one)
// @ts-ignore
import Layout from "../layouts/Layout.astro"

const render = async (slots: Record<string, string>) =>
  (await AstroContainer.create()).renderToString(Layout, {
    props: { title: "Example" },
    slots: { default: "<p>body</p>", ...slots },
  })

describe("Layout head slot", () => {
  describe("Given a page that fills the head slot", () => {
    it("Then its tags are the last thing in <head>", async () => {
      const html = await render({
        head: '<meta name="robots" content="noindex">',
      })
      const head = html.slice(html.indexOf("<head>"), html.indexOf("</head>"))
      expect(
        head.trimEnd().endsWith('<meta name="robots" content="noindex">')
      ).toBe(true)
    })
  })

  describe("Given a page that leaves the head slot empty", () => {
    it("Then <head> holds no robots tag and no stylesheet", async () => {
      const html = await render({})
      const head = html.slice(html.indexOf("<head>"), html.indexOf("</head>"))
      expect(head).not.toContain("robots")
      expect(head).not.toContain("stylesheet")
    })
  })
})
