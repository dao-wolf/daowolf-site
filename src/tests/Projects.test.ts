import { describe, it, expect, beforeAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"
import { execFileSync } from "child_process"
import { projects, shareImageAlt } from "../data/projects"
import { toolFacts } from "../data/toolFacts"
import { ogFingerprint } from "../../scripts/og-fingerprint.mjs"

const load = (page: string) => {
  try {
    return cheerio.load(
      fs.readFileSync(path.join(process.cwd(), "dist", page), "utf-8")
    )
  } catch {
    return cheerio.load("")
  }
}

const text = (el: cheerio.Cheerio<any>) => el.text().replace(/\s+/g, " ").trim()

describe("Projects page (Build Verification)", () => {
  let $: cheerio.CheerioAPI

  beforeAll(() => {
    $ = load("projects/index.html")
  })

  describe("Given a visitor opens /projects", () => {
    it("Then it has its own heading and the one-line hero", () => {
      // Profile's h1 is in the sidebar on every page: check the article's own.
      expect($("article h1").length).toBe(1)
      expect(text($("article h1"))).toBe("Projects")
      expect(text($("article .lead"))).toBe(
        "Free tools I'm building in the open"
      )
    })

    it("Then it shows one card per project", () => {
      expect(projects.length).toBeGreaterThan(0)
      expect($(".project-card").length).toBe(projects.length)
    })

    describe.each(projects.map((p, i) => [p.name, p, i] as const))(
      "When it reaches the %s card",
      (_, project, i) => {
        const card = () => $(".project-card").eq(i)

        it("Then its main link is the project's name, which CSS stretches over the whole card", () => {
          // A screen reader hears the name as the link, and the rest as text
          const links = card().find("h2 a")
          expect(links.length).toBe(1)
          expect(links.attr("href")).toBe(project.href)
          expect(text(links)).toBe(project.name)
        })

        const facts = toolFacts(project.slug)

        it(`Then its only other link is ${facts ? "its source on GitHub" : "none"}`, () => {
          const links = card().find("a").not("h2 a")
          expect(links.map((_, a) => $(a).attr("href")).get()).toEqual(
            facts ? [facts.repo] : []
          )
          // The visible text is part of the name, so voice control users can say what they see
          if (facts) {
            expect(links.attr("aria-label")).toBe(
              `${project.name}: open source on GitHub`
            )
            // GitHub's mark is decoration. The label already names the link, and hiding the mark too keeps it
            // silent if the label is ever dropped
            expect(links.find("svg.github").attr("aria-hidden")).toBe("true")
          }
        })

        it(`Then it shows ${facts ? "the installed version first, then " : ""}the status, type, name and one-line purpose`, () => {
          const tags = card()
            .find(".tags > *")
            .map((_, tag) => text($(tag)))
            .get()
          expect(tags).toEqual(
            [facts && `v${facts.version}`, project.status, project.kind].filter(
              Boolean
            )
          )
          expect(text(card().find(".badge")).toLowerCase()).toBe(project.status)
          expect(text(card().find(".kind"))).toBe(project.kind ?? "")
          expect(text(card().find("h2"))).toBe(project.name)
          expect(text(card().find(".purpose"))).toBe(project.purpose)
        })

        const size = facts?.size ?? project.size

        it(`Then it shows its size ${facts?.size ? "as its package counts it" : "from projects.ts"}`, () => {
          const items = card()
            .find(".size li")
            .map((_, li) => text($(li)))
            .get()
          expect(items).toEqual(size?.map(([n, what]) => `${n} ${what}`) ?? [])
        })

        it("Then it says it's free, needs no sign-up and runs in the browser", () => {
          expect(text(card().find(".promise"))).toBe(
            "Free No sign-up Runs in your browser"
          )
        })

        it(`Then its footer shows ${facts?.built ? "the month it was built and " : ""}that it's open source`, () => {
          const source = facts ? "Open source on GitHub" : "Open source"
          expect(text(card().find(".facts"))).toBe(
            [facts?.built && `Updated ${facts.built}`, source, "Try it →"]
              .filter(Boolean)
              .join(" ")
          )
          expect(card().find(".go").attr("aria-hidden")).toBe("true")
        })

        // A card's cover is drawn in src/components/covers/<slug>.astro
        const hasCover = fs.existsSync(
          path.join(
            process.cwd(),
            "src/components/covers",
            `${project.slug}.astro`
          )
        )

        it(`Then it shows ${hasCover ? "its drawn cover" : "a plain panel, having no cover"}, which says nothing to a screen reader`, () => {
          // The link names the project, so a picture would only repeat it
          const svg = card().find(".project-cover svg")
          const panel = card().find(".project-placeholder")
          expect(card().find("img").length).toBe(0)
          expect([svg.length, panel.length]).toEqual(hasCover ? [1, 0] : [0, 1])
          if (hasCover) {
            expect(svg.attr("viewBox")).toBe("0 0 640 400")
            expect(svg.attr("aria-hidden")).toBe("true")
          } else expect(panel.attr("aria-hidden")).toBe("true")
        })
      }
    )
  })

  describe("Given every card is drawn", () => {
    it("Then no screenshot is left in src/assets/projects, where nothing reads it", () => {
      const dir = path.join(process.cwd(), "src/assets/projects")
      // Images only: Finder may leave a .DS_Store, which git ignores
      const left = fs.existsSync(dir)
        ? fs
            .readdirSync(dir)
            .filter(file => /\.(png|jpe?g|webp|avif)$/i.test(file))
        : []
      expect(left).toEqual([])
    })
  })

  describe("Given the covers are inline SVG on one page", () => {
    // ProjectCover.astro and each src/components/covers/<slug>.astro, as written
    const coverDir = path.join(process.cwd(), "src/components/covers")
    const sources = [
      path.join(process.cwd(), "src/components/ProjectCover.astro"),
      ...fs.readdirSync(coverDir).map(file => path.join(coverDir, file)),
    ].map(file => [file, fs.readFileSync(file, "utf8")] as const)
    // Every class the built page's covers use
    const coverClasses = () =>
      new Set(
        $(".cover-art, .cover-art *")
          .map((_, el) => ($(el).attr("class") ?? "").split(/\s+/))
          .get()
          .filter(Boolean)
      )

    it("Then no two elements share an id, and every url(#…) points to one, so no gradient or arrow goes missing", () => {
      const ids = $("[id]")
        .map((_, el) => $(el).attr("id"))
        .get()
      expect($(".cover-art [id]").length).toBeGreaterThan(0)
      expect(new Set(ids).size).toBe(ids.length)
      const refs = $(".cover-art *")
        .map((_, el) => Object.values(el.attribs))
        .get()
        .flatMap(value => [...value.matchAll(/url\(#([^)]+)\)/g)])
        .map(match => match[1])
      expect(refs.length).toBeGreaterThan(0)
      expect(refs.filter(ref => !ids.includes(ref))).toEqual([])
    })

    it("Then every colour comes from the tokens in global.css (ADR 005), never written into a cover", () => {
      for (const [file, source] of sources) {
        expect(source, file).not.toMatch(
          /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(/i
        )
        // A paint attribute may only point at a gradient or pattern, or be none: no "white" or "black"
        const paints = [
          ...source.matchAll(/\b(?:fill|stroke|stop-color|color)="([^"]*)"/g),
        ].map(match => match[1])
        expect(
          paints.filter(
            paint => paint !== "none" && !/^url\(#[\w-]+\)$/.test(paint)
          ),
          file
        ).toEqual([])
      }
    })

    it("Then every class a cover uses is styled, by its own file or ProjectCover's :global() rules, so no shape falls back to black", () => {
      const css = (file: string) =>
        fs.readFileSync(file, "utf8").split("<style>")[1] ?? ""
      const classesIn = (style: string, pattern = /\.([a-z][\w-]*)/gi) =>
        new Set([...style.matchAll(pattern)].map(match => match[1]))
      const frame = css(sources[0][0])
      // The frame styles its own shapes, and shares only its :global() classes with the motifs
      const shared = classesIn(frame, /:global\(\.([\w-]+)/g)
      const unstyled = (els: cheerio.Cheerio<any>, styled: Set<string>) =>
        els
          .map((_, el) => ($(el).attr("class") ?? "").split(/\s+/))
          .get()
          .filter(name => name && !styled.has(name))
      let checked = 0
      $(".project-card").each((i, card) => {
        const svg = $(card).find(".cover-art")
        if (!svg.length) return
        // The frame's elements carry its scope attribute; the motif's don't
        const scope = Object.keys(svg.get(0)!.attribs).find(name =>
          name.startsWith("data-astro-cid-")
        )!
        const own = svg.find("*").filter((_, el) => scope in el.attribs)
        const motif = svg.find("*").filter((_, el) => !(scope in el.attribs))
        const style = css(path.join(coverDir, `${projects[i].slug}.astro`))
        expect(unstyled(svg.add(own), classesIn(frame))).toEqual([])
        expect(
          unstyled(motif, new Set([...shared, ...classesIn(style)])),
          projects[i].slug
        ).toEqual([])
        checked += motif.length
      })
      expect(checked).toBeGreaterThan(0)
    })

    it("Then no class in a cover is also a site-wide class in global.css, which would restyle it", () => {
      // global.css's .section, for one, fades its elements in and pads them
      const global = fs.readFileSync(
        path.join(process.cwd(), "src/styles/global.css"),
        "utf8"
      )
      const clashes = [...coverClasses()].filter(name =>
        new RegExp(`\\.${name}(?![\\w-])`).test(global)
      )
      expect(clashes).toEqual([])
    })
  })

  describe.each(projects.map(p => [p.name, p] as const))(
    "Given %s's page is shared as a link",
    (_, project) => {
      it("Then its preview is its own 1200×630 image, made by `pnpm screenshots` from its card", () => {
        const page = load(`${project.href.replace(/^\//, "")}/index.html`)
        const image = `/projects/${project.slug}/og.png`
        expect(page('meta[property="og:image"]').attr("content")).toBe(
          `https://daowolf.com${image}`
        )
        expect(page('meta[name="twitter:card"]').attr("content")).toBe(
          "summary_large_image"
        )
        // A PNG's width and height are bytes 16 to 23 of its header
        const png = fs.readFileSync(path.join(process.cwd(), "dist", image))
        expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([
          1200, 630,
        ])
      })

      it("Then its preview's alt text is the name and purpose the image shows, then its cover, all from projects.ts", () => {
        const page = load(`${project.href.replace(/^\//, "")}/index.html`)
        expect(page('meta[property="og:image:alt"]').attr("content")).toBe(
          `${project.name}. ${project.purpose} ${project.coverAlt}`
        )
        expect(project.coverAlt.length).toBeGreaterThan(20)
      })

      it("Then its preview was made from the card as it is now (else rerun `pnpm build && pnpm screenshots`, and if the cover changed, its coverAlt)", () => {
        const made = JSON.parse(
          fs.readFileSync(
            path.join(process.cwd(), "scripts/og-images.json"),
            "utf8"
          )
        )
        const built = fs.readFileSync(
          path.join(process.cwd(), "dist/projects/index.html"),
          "utf8"
        )
        expect(made[project.slug]).toBe(ogFingerprint(built, project.href))
      })
    }
  )

  describe("Given a preview's fingerprint needs exactly one card to link to the project", () => {
    const card = (href: string) =>
      `<li class="project-card"><h2><a href="${href}">A</a></h2></li>`

    it.each([
      ["no card", card("/projects/b"), 0],
      ["two cards", card("/projects/a") + card("/projects/a"), 2],
    ])("Then a page with %s fails, naming how many it found", (_, html, n) => {
      expect(() => ogFingerprint(`<ul>${html}</ul>`, "/projects/a")).toThrow(
        `/projects/ has ${n} cards linking to /projects/a`
      )
    })
  })

  describe("Given every page under /projects/ is a project", () => {
    it("Then each one has an entry in projects.ts, so it gets a card and a menu sub-item", () => {
      const pages = fs
        .readdirSync(path.join(process.cwd(), "dist/projects"), {
          withFileTypes: true,
        })
        .filter(entry => entry.isDirectory())
        .map(entry => `/projects/${entry.name}`)
      expect(pages.length).toBeGreaterThan(0)
      expect(projects.map(p => p.href)).toEqual(expect.arrayContaining(pages))
    })
  })

  describe("Given `pnpm screenshots` reads projects.ts with plain Node", () => {
    it("Then Node can import it: no image imports, aliases or TypeScript-only syntax", () => {
      const read = `const { projects } = await import("./src/data/projects.ts")
        console.log(JSON.stringify(projects.map(p => p.slug)))`
      const out = execFileSync(
        process.execPath,
        [
          "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
          "--input-type=module",
          "-e",
          read,
        ],
        { cwd: process.cwd(), encoding: "utf8" }
      )
      expect(JSON.parse(out)).toEqual(projects.map(p => p.slug))
    })
  })

  describe("Given a page asks for the alt text of a project that isn't in projects.ts", () => {
    it("Then the build fails, naming it, rather than leaving the image undescribed", () => {
      expect(() => shareImageAlt("no-such-project")).toThrow(
        'No project "no-such-project" in projects.ts'
      )
    })
  })

  describe("Given the Initiative Playbook is a main product, not a project", () => {
    it("Then it has no card on /projects", () => {
      expect($('.project-card a[href="/initiative-playbook"]').length).toBe(0)
      expect(projects.map(p => p.href)).not.toContain("/initiative-playbook")
    })
  })
})
