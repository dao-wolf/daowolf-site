import { describe, it, expect } from "vitest"
import { experimental_AstroContainer as AstroContainer } from "astro/container"
import * as cheerio from "cheerio"
// tsc does not know .astro files, but `astro check` does: ts-ignore holds for both (ts-expect-error fails in one)
// @ts-ignore
import FoldStage from "../components/FoldStage.astro"

// A stage given as a path (a picture under public/) instead of an import: the page can't size it, so the caller does.
describe("FoldStage with a picture given as a path (unit)", () => {
  const render = async (props: Record<string, unknown>) => {
    const container = await AstroContainer.create()
    return container.renderToString(FoldStage, {
      props: { alt: "A picture", caption: "A caption", ...props },
      slots: { default: "A note." },
    })
  }

  it("When it has a width and a height, Then it is a lazy, sized picture that links to the file itself", async () => {
    const $ = cheerio.load(
      await render({ src: "/stage.png", width: 1060, height: 560 })
    )
    const img = $("a.fold-stage-link img")
    expect(img.attr("src")).toBe("/stage.png")
    expect(img.attr("width")).toBe("1060")
    expect(img.attr("height")).toBe("560")
    expect(img.attr("loading")).toBe("lazy")
    expect($("a.fold-stage-link").attr("href")).toBe("/stage.png")
  })

  it("When the width or the height is missing, Then the build fails and names the stage", async () => {
    await expect(render({ src: "/stage.png", width: 1060 })).rejects.toThrow(
      /needs a width and a height/
    )
    await expect(render({ src: "/stage.png", height: 560 })).rejects.toThrow(
      /A caption/
    )
  })
})
