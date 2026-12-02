import { describe, it, expect, beforeAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"
import { projects } from "../data/projects"
import { JOB_TRACKER_PAGE } from "../data/jobTrackerPage"

const load = (page: string) =>
  cheerio.load(fs.readFileSync(path.join(process.cwd(), "dist", page), "utf-8"))
const trackerHref = `/${JOB_TRACKER_PAGE.slug}`
// The job tracker page is built only while src/data/job-search.json exists, and its menu item with it
const jobTrackerBuilt = fs.existsSync(
  path.join(process.cwd(), "dist", trackerHref, "index.html")
)

describe("Navigation (Build Verification)", () => {
  let $: cheerio.CheerioAPI

  beforeAll(() => {
    const html = fs.readFileSync(
      path.join(process.cwd(), "dist/index.html"),
      "utf-8"
    )
    $ = cheerio.load(html)
  })

  describe("Given the navigation is rendered", () => {
    it("Then should render the complete navigation structure", () => {
      expect($(".nav").length).toBe(1)
      expect($(".nav-list").length).toBe(1)
    })

    it("Then should match snapshot of Navigation HTML structure", () => {
      // Without the job tracker item, which exists only with its data file and is tested below
      const nav = $(".nav").clone()
      nav.find(`a[href="${trackerHref}"]`).closest(".nav-item").remove()
      expect(nav.html()).toMatchSnapshot()
    })

    it("Then every menu link goes to a page that is built", () => {
      const hrefs = $(".nav-list > .nav-item > a")
        .map((_, a) => $(a).attr("href") as string)
        .get()
      expect(hrefs.length).toBeGreaterThan(4)
      for (const href of hrefs) {
        const file = path.join(
          process.cwd(),
          "dist",
          href === "/" ? "" : href,
          "index.html"
        )
        expect(fs.existsSync(file), `${href} has no page in dist/`).toBe(true)
      }
    })

    it("Then should have correct links", () => {
      // Home
      const homeLink = $('.nav-list a[href="/"]')
      expect(homeLink.length).toBe(1)
      expect(homeLink.text()).toContain("Home")

      // Services
      expect($('.nav-list a[href="/services"]').length).toBe(1)

      // Blog
      expect($('.nav-list a[href="/blog"]').length).toBe(1)
    })

    it("Then social links should function", () => {
      const linkedin = $('.social a[href*="linkedin.com"]')
      expect(linkedin.length).toBe(1)
      expect(linkedin.attr("target")).toBe("_blank")
    })

    it("Then active state logic should work (About page should be active here)", () => {
      // Since we loaded index.html, the "/" link should have the "active" class
      const homeLink = $('.nav-list a[href="/"]')
      expect(homeLink.hasClass("active")).toBe(true)

      // Blog link should NOT be active
      const blogLink = $('.nav-list a[href="/blog"]')
      expect(blogLink.hasClass("active")).toBe(false)
    })

    it("Then Projects sits after Playbook and before Blog, and its sub-items stay closed", () => {
      const labels = $(".nav-list > .nav-item > .nav-link")
        .map((_, a) => $(a).text().replace(/\s+/g, " ").trim())
        .get()
      expect(labels).toEqual([
        "⌂ Home",
        "⚡ Services",
        "◇ Playbook",
        "▦ Projects",
        "✎ Blog",
        ...(jobTrackerBuilt ? ["◔ Job Tracker"] : []),
      ])
      expect($('.nav-list > .nav-item > a[href="/projects"]').length).toBe(1)
      expect($(".nav-sublist").length).toBe(0)
    })
  })

  describe.runIf(jobTrackerBuilt)(
    "Given the job tracker page is built, so visitors can reach it from the menu",
    () => {
      const item = ($page: cheerio.CheerioAPI) =>
        $page(`.sidebar .nav-list > .nav-item > a[href="${trackerHref}"]`)

      it.each(["index.html", "blog/index.html", "services/index.html"])(
        "Then %s has Job Tracker as the last menu item, linking to the page",
        page => {
          const link = item(load(page))
          expect(link.length).toBe(1)
          expect(link.text().replace(/\s+/g, " ").trim()).toBe("◔ Job Tracker")
          expect(link.closest(".nav-item").next().length).toBe(0)
        }
      )

      it("Then on its own page only Job Tracker is the current and the active item", () => {
        const $tracker = load(`${JOB_TRACKER_PAGE.slug}/index.html`)
        expect(item($tracker).hasClass("active")).toBe(true)
        expect(item($tracker).attr("aria-current")).toBe("page")
        expect($tracker('.nav [aria-current="page"]').length).toBe(1)
        expect($tracker(".nav .nav-link.active").length).toBe(1)
      })

      it("Then on other pages it is neither active nor current", () => {
        for (const page of ["index.html", "blog/index.html"]) {
          const link = item(load(page))
          expect(link.hasClass("active"), page).toBe(false)
          expect(link.attr("aria-current"), page).toBeUndefined()
        }
      })
    }
  )

  describe("Given the Initiative Playbook keeps its own menu item", () => {
    it("Then its link is unchanged: same address, label and icon", () => {
      const playbook = $('.nav-list a[href="/initiative-playbook"]')
      expect(playbook.length).toBe(1)
      expect(playbook.text().replace(/\s+/g, " ").trim()).toBe("◇ Playbook")
    })

    it("Then on the playbook page only Playbook is active, with no sub-items", () => {
      const $playbook = load("initiative-playbook/index.html")
      const playbook = $playbook('.nav-list a[href="/initiative-playbook"]')
      expect(playbook.hasClass("active")).toBe(true)
      expect(playbook.attr("aria-current")).toBe("page")
      expect(
        $playbook('.nav-list a[href="/projects"]').hasClass("active")
      ).toBe(false)
      expect($playbook(".nav-sublist").length).toBe(0)
    })
  })

  describe("Given a visitor is in the Projects section", () => {
    const subLinks = ($page: cheerio.CheerioAPI) =>
      $page(".nav-sublist a")
        .map((_, a) => ({
          href: $page(a).attr("href"),
          label: $page(a).text().trim(),
        }))
        .get()
    const everyProject = projects.map(p => ({ href: p.href, label: p.name }))

    it("Then /projects marks Projects as the page and lists every project under it", () => {
      const $projects = load("projects/index.html")
      const parent = $projects('.nav-list > .nav-item > a[href="/projects"]')
      expect(parent.hasClass("active")).toBe(true)
      expect(parent.attr("aria-current")).toBe("page")
      // The sidebar is also the mobile menu, so this covers both
      expect($projects(".sidebar .nav-sublist").length).toBe(1)
      expect(subLinks($projects)).toEqual(everyProject)
      expect($projects(".nav-sublist [aria-current]").length).toBe(0)
    })

    it.each(projects.map(p => [p.name, p] as const))(
      "Then %s's page opens Projects and marks the project as the page",
      (_, project) => {
        const $page = load(`${project.href.replace(/^\//, "")}/index.html`)
        const parent = $page('.nav-list > .nav-item > a[href="/projects"]')
        expect(parent.hasClass("active")).toBe(true)
        expect(parent.attr("aria-current")).toBe("true")
        expect(subLinks($page)).toEqual(everyProject)
        const current = $page('.nav [aria-current="page"]')
        expect(current.length).toBe(1)
        expect(current.attr("href")).toBe(project.href)
      }
    )
  })
})
