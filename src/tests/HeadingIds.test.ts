import { describe, it, expect } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"
import Slugger from "github-slugger"
import {
  cleanHeadingIdsPlugin,
  headingId,
  headingTextForId,
  headingTextWithFrontmatter,
  resolveFrontmatterExpression,
} from "../lib/headingIds.mjs"
import golden from "./fixtures/heading-ids.json"

const INVISIBLE = /[\p{Cf}\p{Variation_Selector}ㅤﾠ]/u

describe("Heading ids (unit)", () => {
  describe("Given a heading's text", () => {
    it("When it has invisible characters, Then they are taken out", () => {
      expect(headingTextForId("a️b")).toBe("ab") // variation selector
      expect(headingTextForId("a​b")).toBe("ab") // zero-width space
      expect(headingTextForId("a‌b‍c")).toBe("abc") // zero-width non-joiner and joiner
      expect(headingTextForId("a⁠b")).toBe("ab") // word joiner
      expect(headingTextForId("a­b")).toBe("ab") // soft hyphen
      expect(headingTextForId("﻿ab")).toBe("ab") // byte order mark
      expect(headingTextForId("a‎b")).toBe("ab") // direction mark
      expect(headingTextForId("aㅤbﾠc")).toBe("abc") // Hangul fillers
    })

    it("When it starts with an emoji, Then the emoji and the spaces after it go, so the id can't start with a hyphen", () => {
      expect(headingTextForId("🛠️ Building")).toBe("Building")
      expect(headingTextForId("💡  Idea")).toBe("Idea")
      expect(headingTextForId("👩‍💻 Coding")).toBe("Coding")
      expect(headingTextForId("🚀🚀 Two")).toBe("Two")
      expect(headingTextForId("  🔍 Spaced")).toBe("Spaced")
    })

    it("When it starts with a skin-toned emoji, a flag or a keycap, Then those go too", () => {
      expect(headingTextForId("👍🏽 Tone")).toBe("Tone")
      expect(headingTextForId("🧑🏽‍💻 Dev")).toBe("Dev")
      expect(headingTextForId("🇬🇧 UK news")).toBe("UK news")
      expect(headingTextForId("1️⃣ First")).toBe("1 First")
      expect(headingTextForId("#️⃣ Hash")).toBe("Hash")
    })

    it("When it starts with a symbol or punctuation and a space, Then those go, so the id can't start with a hyphen", () => {
      expect(headingTextForId("→ Next")).toBe("Next")
      expect(headingTextForId("- Dash")).toBe("Dash")
    })

    it("When it starts with an underscore, Then it is kept: the slug keeps underscores", () => {
      expect(headingTextForId("_private")).toBe("_private")
    })

    it("When an emoji is later in the heading, Then it stays (the slug drops it)", () => {
      expect(headingTextForId("Heading 🚀 rocket")).toBe("Heading 🚀 rocket")
    })

    it("When it has no emoji, Then it is only trimmed", () => {
      expect(headingTextForId("  We've mastered the how ")).toBe(
        "We've mastered the how"
      )
    })

    it("When a digit starts it, Then it is kept", () => {
      expect(headingTextForId("1 first")).toBe("1 first")
    })
  })

  describe("Given headings that start with an emoji, as a long post's do", () => {
    it("Then each id is clean words and hyphens, with no invisible character", () => {
      const slugger = new Slugger()
      const ids = [
        "🛠️ Building a small tool",
        "💡 First: name the problem",
        "🔍 Second: look closely",
        "🧩 Third: pick a shape",
        "🔁 The loop: how it repeats",
        "🏗️ The frame: structure",
        "🚀 Last: ship it",
        "📏 Check: look back",
        "🔭 It's a stand-in",
      ].map(text => headingId(text, slugger))
      expect(ids).toEqual([
        "building-a-small-tool",
        "first-name-the-problem",
        "second-look-closely",
        "third-pick-a-shape",
        "the-loop-how-it-repeats",
        "the-frame-structure",
        "last-ship-it",
        "check-look-back",
        "its-a-stand-in",
      ])
      for (const id of ids) {
        expect(id).not.toMatch(INVISIBLE)
        expect(id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      }
    })
  })

  describe("Given headings that repeat or have no words", () => {
    it("Then a repeat gets -1, -2 like Astro's own, even under different emoji", () => {
      const slugger = new Slugger()
      expect(headingId("🛠️ Idea", slugger)).toBe("idea")
      expect(headingId("💡 Idea", slugger)).toBe("idea-1")
      expect(headingId("Idea", slugger)).toBe("idea-2")
    })

    it("Then a heading of nothing but an emoji, a flag or a skin-toned emoji becomes 'section', then 'section-1'", () => {
      const slugger = new Slugger()
      expect(headingId("🚀", slugger)).toBe("section")
      expect(headingId("🇬🇧", slugger)).toBe("section-1")
      expect(headingId("👍🏽", slugger)).toBe("section-2")
    })

    it("Then every id made from these odd headings is clean words and hyphens", () => {
      const slugger = new Slugger()
      for (const text of [
        "👍🏽 Tone",
        "🇬🇧 UK news",
        "🧑🏽‍💻 Dev",
        "1️⃣ First",
        "#️⃣ Hash",
        "→ Next",
      ])
        expect(headingId(text, slugger)).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    })
  })

  describe("Given a heading with no emoji, as in every existing post", () => {
    it("Then the id is what github-slugger, which Astro uses, makes of the text", () => {
      const texts = [
        "We've mastered the how",
        "The invisible context gap",
        "Map your own initiative",
        "Credits and what's next",
        "Q&A: C++ and 100% of it?",
        "Ünïcode héadings – with “quotes”",
        "snake_case and kebab-case",
        "Idea",
        "Idea",
      ]
      const own = new Slugger()
      const theirs = new Slugger()
      expect(texts.map(text => headingId(text, own))).toEqual(
        texts.map(text => theirs.slug(text))
      )
    })
  })

  describe("Given an MDX heading that uses a frontmatter expression", () => {
    const fm = {
      title: "My Title",
      nested: { list: ["zero", "one"] },
      count: 3,
    }

    it("Then the expression is read the way Astro reads it", () => {
      expect(resolveFrontmatterExpression("frontmatter.title", fm)).toBe(
        "My Title"
      )
      expect(
        resolveFrontmatterExpression("frontmatter.nested.list[1]", fm)
      ).toBe("one")
      expect(resolveFrontmatterExpression('frontmatter["title"]', fm)).toBe(
        "My Title"
      )
      expect(resolveFrontmatterExpression("frontmatter['title']", fm)).toBe(
        "My Title"
      )
      expect(resolveFrontmatterExpression("frontmatter[0]", fm)).toBeUndefined()
    })

    it("Then anything else, or a value that is not a string, is not resolved", () => {
      expect(resolveFrontmatterExpression("title", fm)).toBeUndefined()
      expect(resolveFrontmatterExpression("frontmatter", fm)).toBeUndefined()
      expect(
        resolveFrontmatterExpression("frontmatter.count", fm)
      ).toBeUndefined()
      expect(
        resolveFrontmatterExpression("frontmatter.missing.deeper", fm)
      ).toBeUndefined()
      expect(
        resolveFrontmatterExpression("frontmatter.title.length", fm)
      ).toBeUndefined()
    })

    it("Then a name that only starts like it, or a path through a string or a null, is not resolved", () => {
      const more = {
        ...fm,
        nothing: null,
        long: Array.from({ length: 11 }, (_, i) => `item${i}`),
      }
      expect(
        resolveFrontmatterExpression("frontmatterX.title", more)
      ).toBeUndefined()
      expect(
        resolveFrontmatterExpression("frontmatter.title.0", more)
      ).toBeUndefined()
      expect(
        resolveFrontmatterExpression("frontmatter.nothing.x", more)
      ).toBeUndefined()
      // An index of two digits is read whole
      expect(resolveFrontmatterExpression("frontmatter.long[10]", more)).toBe(
        "item10"
      )
      expect(resolveFrontmatterExpression("frontmatter.long[1]", more)).toBe(
        "item1"
      )
    })

    it("Then a block expression is filled in too, plain text that looks like one is not, and an empty one adds nothing", () => {
      const heading = {
        tagName: "h2",
        children: [
          {
            tagName: "",
            type: "mdxFlowExpression",
            value: "frontmatter.title",
          },
          { tagName: "", type: "text", value: " frontmatter.title" },
          { tagName: "", type: "mdxTextExpression" },
        ],
      }
      expect(headingTextWithFrontmatter(heading, fm)).toBe(
        "My Title frontmatter.title"
      )
    })

    it("Then a heading's text has the expression filled in, and the rest of it as written", () => {
      const heading = {
        tagName: "h2",
        children: [
          { tagName: "", type: "text", value: "About " },
          {
            tagName: "",
            type: "mdxTextExpression",
            value: " frontmatter.title ",
          },
          { tagName: "", type: "text", value: " and {other}" },
          { tagName: "", type: "mdxTextExpression", value: "somethingElse" },
        ],
      }
      expect(headingTextWithFrontmatter(heading, fm)).toBe(
        "About My Title and {other}somethingElse"
      )
    })

    it("Then the plugin's id for it is the one Astro would make, with and without an emoji first", () => {
      const heading = (emoji: string) => ({
        tagName: "h2",
        properties: {} as { id?: unknown },
        children: [
          { tagName: "", type: "text", value: `${emoji}About ` },
          {
            tagName: "",
            type: "mdxTextExpression",
            value: "frontmatter.title",
          },
        ],
      })
      const ctx = {
        // What Astro's text collector would give for the heading before the expression is filled in
        textContent: () => "About frontmatter.title",
        data: { astro: { frontmatter: fm } },
        setProperty: (
          n: { properties?: { id?: unknown } },
          _name: string,
          value: string
        ) => {
          n.properties = { id: value }
        },
      }
      const plain = heading("")
      const withEmoji = heading("🎯 ")
      const factory = cleanHeadingIdsPlugin()
      factory().element.visit(plain as never, ctx as never)
      factory().element.visit(withEmoji as never, ctx as never)
      expect(plain.properties.id).toBe("about-my-title")
      expect(withEmoji.properties.id).toBe("about-my-title")
    })
  })

  describe("Given the plugin Astro runs on each document", () => {
    const node = (tagName: string, text: string, id?: string) => ({
      tagName,
      text,
      properties: id === undefined ? {} : { id },
    })
    // As in production: astro.config.mjs makes the plugin once, and Astro calls it for each document
    const factory = cleanHeadingIdsPlugin()
    const run = (nodes: ReturnType<typeof node>[]) => {
      const ctx = {
        textContent: (n: { text?: string }) => n.text ?? "",
        setProperty: (
          n: { properties?: { id?: unknown } },
          name: string,
          value: string
        ) => {
          expect(name).toBe("id")
          n.properties = { ...n.properties, id: value }
        },
      }
      const plugin = factory()
      nodes.forEach(n => plugin.element.visit(n as never, ctx as never))
      return nodes.map(n => n.properties.id)
    }

    it("Then it is named, and visits h1 to h6 and nothing else", () => {
      const plugin = cleanHeadingIdsPlugin()()
      expect(plugin.name).toBe("clean-heading-ids")
      expect(plugin.element.filter).toEqual([
        "h1",
        "h2",
        "h3",
        "h4",
        "h5",
        "h6",
      ])
    })

    it("Then it gives each heading a clean id", () => {
      expect(
        run([node("h2", "🛠️ Building"), node("h3", "Sub heading")])
      ).toEqual(["building", "sub-heading"])
    })

    it("Then a heading that already has an id keeps it", () => {
      expect(run([node("h2", "Idea", "mine"), node("h2", "Idea")])).toEqual([
        "mine",
        "idea",
      ])
    })

    it("Then a heading object with no properties at all still gets its id", () => {
      const bare = { tagName: "h2", text: "No properties" } as never
      const ctx = {
        textContent: (n: { text?: string }) => n.text ?? "",
        setProperty: (n: { id?: string }, _name: string, value: string) => {
          n.id = value
        },
      }
      factory().element.visit(bare, ctx as never)
      expect((bare as { id?: string }).id).toBe("no-properties")
    })

    it("Then a heading that mentions frontmatter reads fine when the document has no frontmatter data", () => {
      const heading = (text: string) => ({
        tagName: "h2",
        text,
        children: [{ tagName: "", type: "text", value: text }],
        properties: {} as { id?: unknown },
      })
      const make = (data: unknown) => ({
        textContent: (n: { text?: string }) => n.text ?? "",
        data,
        setProperty: (
          n: { properties?: { id?: unknown } },
          _name: string,
          value: string
        ) => {
          n.properties = { id: value }
        },
      })
      for (const data of [undefined, {}, { astro: {} }]) {
        const h = heading("About frontmatter basics")
        factory().element.visit(h as never, make(data) as never)
        expect(h.properties.id).toBe("about-frontmatter-basics")
      }
    })

    it("Then each document has its own counter: the same heading is not 'idea-1' in the next post", () => {
      expect(run([node("h2", "Idea")])).toEqual(["idea"])
      expect(run([node("h2", "Idea")])).toEqual(["idea"])
    })
  })
})

describe("Heading ids in the live build", () => {
  const dist = path.join(process.cwd(), "dist")
  const idsOf = (slug: string) => {
    const $ = cheerio.load(
      fs.readFileSync(path.join(dist, "blog", slug, "index.html"), "utf8")
    )
    return $(".article-content :is(h1,h2,h3,h4,h5,h6)")
      .map((_, el) => [[Number(el.tagName[1]), $(el).attr("id")]])
      .get()
  }

  it("Then the existing posts' heading ids are the ones they had before (a recorded list)", () => {
    for (const [slug, ids] of Object.entries(golden))
      expect(idsOf(slug), slug).toEqual(ids)
    expect(Object.keys(golden)).toEqual([
      "triple-diamond-initiative-playbook",
      "to-new-beginnings",
    ])
    expect(golden["triple-diamond-initiative-playbook"].length).toBeGreaterThan(
      3
    )
  })

  it("Then no id anywhere in the build holds an invisible character", () => {
    const files = fs
      .readdirSync(dist, { recursive: true, encoding: "utf8" })
      .filter(f => f.endsWith(".html") && !f.startsWith("tools/"))
    expect(files.length).toBeGreaterThan(5)
    for (const file of files) {
      const $ = cheerio.load(fs.readFileSync(path.join(dist, file), "utf8"))
      $("[id]").each((_, el) => {
        expect($(el).attr("id"), `${file} #${$(el).attr("id")}`).not.toMatch(
          INVISIBLE
        )
      })
    }
  })
})

describe("Heading ids through the site's own Markdown processor", () => {
  // The unit tests above call the plugin directly. This one renders Markdown with the processor that
  // astro.config.mjs hands to Astro, so it fails if the plugin is not wired in.
  it("Then a heading that starts with an emoji gets a clean id, and one that is only an emoji gets 'section'", async () => {
    const { default: config } = await import("../../astro.config.mjs")
    const processor = config.markdown?.processor as {
      createRenderer(shared: object): Promise<{
        render(
          source: string,
          options: object
        ): Promise<{
          code: string
          metadata: { headings: { slug: string }[] }
        }>
      }>
    }
    const renderer = await processor.createRenderer({ syntaxHighlight: false })
    const { code, metadata } = await renderer.render(
      "## 🛠️ Building x\n\n## 🚀\n\n## Plain heading\n",
      { frontmatter: {} }
    )
    expect(metadata.headings.map(h => h.slug)).toEqual([
      "building-x",
      "section",
      "plain-heading",
    ])
    expect(code).toContain('<h2 id="building-x">')
    expect(code).toContain('<h2 id="section">')
  })
})
