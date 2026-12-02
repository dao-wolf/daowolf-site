import { describe, it, expect, beforeAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"

/**
 * Google Analytics is injected at build time from GA_TRACKING_ID (a GitHub
 * secret on the Build job), behind an opt-in banner (ADR 009). It silently went
 * missing in the Gatsby → Astro migration, so these tests pin it down for
 * whichever way dist/ was built. e2e/consent.spec.ts checks the behaviour.
 */
const distDir = path.join(process.cwd(), "dist")
const trackingId = process.env.GA_TRACKING_ID
const GTAG = "https://www.googletagmanager.com/gtag/js?id="

function htmlFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return htmlFiles(full)
    return entry.name.endsWith(".html") ? [full] : []
  })
}

describe("Google Analytics (Build Verification)", () => {
  let pages: { file: string; $: cheerio.CheerioAPI }[]

  beforeAll(() => {
    pages = htmlFiles(distDir)
      .map(file => ({
        file: path.relative(distDir, file),
        $: cheerio.load(fs.readFileSync(file, "utf-8")),
      }))
      // Redirect stubs bounce straight to a page that records the view.
      .filter(({ $ }) => $('meta[http-equiv="refresh"]').length === 0)
  })

  it("Then should find built pages to check", () => {
    expect(pages.length).toBeGreaterThan(0)
  })

  describe.runIf(trackingId)("Given GA_TRACKING_ID is set at build", () => {
    it("Then no page should load gtag.js before the visitor accepts", () => {
      for (const { file, $ } of pages) {
        expect($('script[src*="googletagmanager"]').length, file).toBe(0)
      }
    })

    it("Then every page should ask first, with Accept and Reject", () => {
      for (const { file, $ } of pages) {
        const banner = $("main #analytics-consent[hidden]")
        expect(banner.length, file).toBe(1)
        expect(banner.find('button[data-consent="granted"]').text(), file).toBe(
          "Accept"
        )
        expect(banner.find('button[data-consent="denied"]').text(), file).toBe(
          "Reject"
        )
        expect(banner.find('a[href="/privacy/#analytics"]').length, file).toBe(
          1
        )
      }
    })

    it("Then the banner's script should load gtag.js for that ID, for analytics only", () => {
      for (const { file, $ } of pages) {
        const loader = $("#analytics-consent + script").text()
        expect(loader, file).toContain(GTAG)
        expect(loader, file).toContain(JSON.stringify(trackingId))
        expect(loader, file).toContain('gtag("config"')
        // The privacy page says the cookies expire when the browser closes.
        expect(loader, file).toContain("cookie_expires: 0")
        for (const ads of ["ad_storage", "ad_user_data", "ad_personalization"])
          expect(loader, file).toMatch(new RegExp(`${ads}: "denied"`))
      }
    })

    it("Then every footer should offer Cookie settings", () => {
      for (const { file, $ } of pages) {
        expect($("footer [data-consent-open]").text(), file).toBe(
          "Cookie settings"
        )
      }
    })
  })

  describe.skipIf(trackingId)("Given GA_TRACKING_ID is not set", () => {
    it("Then no page should load Google Analytics or ask about it", () => {
      for (const { file, $ } of pages) {
        expect($.html(), file).not.toContain("googletagmanager.com")
        expect($("#analytics-consent, [data-consent-open]").length, file).toBe(
          0
        )
      }
    })
  })

  it("Then every page's footer should link to the privacy page", () => {
    for (const { file, $ } of pages) {
      expect($('footer a[href="/privacy/"]').length, file).toBe(1)
    }
  })
})
