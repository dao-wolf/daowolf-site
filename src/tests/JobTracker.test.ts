import { describe, it, expect, beforeAll, afterAll } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"
import { buildSite, FIXTURE } from "./support/buildSite"
import { AUTHOR_NAME } from "../consts"
import { FULL_COUNT_OFFSETS } from "../data/jobViz"

const BUILD_MS = 240_000
const read = (dir: string, file: string) =>
  fs.readFileSync(path.join(dir, file), "utf-8")
const sitemaps = (dir: string) =>
  fs
    .readdirSync(dir)
    .filter(f => f.startsWith("sitemap"))
    .map(f => read(dir, f))
    .join("\n")
const everyFileText = (dir: string) =>
  fs
    .readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter(f => /\.(html|css|xml|js|json)$/.test(f))
    .map(f => read(dir, f))
    .join("\n")
const fixtureData = () => JSON.parse(fs.readFileSync(FIXTURE, "utf-8"))

const built: string[] = []
afterAll(() =>
  built.forEach(dir => fs.rmSync(dir, { recursive: true, force: true }))
)

// Builds the site with a data file written under .astro/, and cleans the file up
function buildWith(name: string, change: (data: any) => void) {
  const dir = fs.mkdtempSync(path.join(process.cwd(), ".astro", `${name}-`))
  const file = path.join(dir, "job-search.json")
  const data = fixtureData()
  change(data)
  fs.writeFileSync(file, JSON.stringify(data))
  try {
    const out = buildSite(file)
    built.push(out)
    return out
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

describe("Given a build without the data file", () => {
  let dir: string
  beforeAll(() => {
    dir = buildSite(
      path.join(process.cwd(), "src/tests/fixtures/no-such-file.json")
    )
    built.push(dir)
  }, BUILD_MS)

  it("Then there is no job tracker page", () => {
    expect(fs.existsSync(path.join(dir, "job-tracker/index.html"))).toBe(false)
    // Only the share image under public/ is left: it names no data and has no page to show it
    expect(fs.readdirSync(path.join(dir, "job-tracker"))).toEqual(["og.png"])
  })

  it("Then the sitemap does not list it", () => {
    expect(sitemaps(dir)).not.toContain("job-tracker")
  })

  it("Then no page links to it, because the menu item exists only with the page", () => {
    expect(read(dir, "index.html")).not.toContain('href="/job-tracker')
    expect(read(dir, "blog/index.html")).not.toContain('href="/job-tracker')
  })

  it("Then nothing from the fixture is anywhere in the build", () => {
    expect(everyFileText(dir)).not.toContain("Fixture note")
  })
})

describe("Given a data file that breaks the contract", () => {
  it(
    "Then the build fails",
    () => {
      expect(() =>
        buildWith("bad", d => (d.applications[0].company = "Acme"))
      ).toThrow()
    },
    BUILD_MS
  )
})

describe("Given stats that disagree with the cards", () => {
  it(
    "Then the build fails",
    () => {
      expect(() => buildWith("stats", d => (d.stats.offers = 4))).toThrow()
    },
    BUILD_MS
  )
})

describe("Given data with no applications", () => {
  it(
    "Then the page builds and every chart says there is too little to show",
    () => {
      const out = buildWith("empty", d => {
        Object.assign(d, { applications: [], notes: [] })
        Object.assign(d.stats, {
          applications: 0,
          human_replies: 0,
          reached_interview: 0,
          final_rounds: 0,
          offers: 0,
          live: 0,
          no_reply_30_days: 0,
          median_days_to_first_reply: null,
          median_based_on: 0,
        })
      })
      const $ = cheerio.load(read(out, "job-tracker/index.html"))
      expect($(".job-viz").length).toBe(4)
      const answers = $(".job-answer")
        .map((_, el) => $(el).text())
        .get()
      expect(answers).toContain("No applications yet.")
      expect(answers).toContain(
        "Too few first replies with exact dates to say how long to wait yet."
      )
      expect(answers).toContain("No replies yet.")
      expect($(".job-score .job-line").text()).toBe("No applications yet.")
      // With nothing at Offer the column stays empty: no reserved card, no booking link, no words in its place
      expect($(".pl-offer .job-card").length).toBe(0)
      expect($(".job-reserve").length).toBe(0)
      expect($(".pl-offer a").length).toBe(0)
      expect($("main").text()).not.toMatch(/Reserved for the right offer/)
      expect($("main").text()).not.toMatch(/Got a role in mind/)
      expect($("main").text()).not.toMatch(/Book an exploratory chat/i)
      expect($('a[href*="calendly.com"]').length).toBe(0)
      expect($("main").text()).not.toMatch(/NaN|undefined|Infinity/)
    },
    BUILD_MS
  )
})

describe("Given a live application that is the only one at screening", () => {
  it(
    "Then the flow says Still at screening, in its labels and its table, and draws it as not stopped",
    () => {
      const out = buildWith("screening", d => {
        // The two ended screening cards go back a stage, and a live one moves there
        for (const c of d.applications)
          if (c.stage_reached === "screening") c.stage_reached = "applied"
        d.applications.find(
          (c: any) => c.state === "live" && c.stage_reached === "applied"
        ).stage_reached = "screening"
        d.stats.reached_interview = 5
      })
      const $ = cheerio.load(read(out, "job-tracker/index.html"))
      const item = $("#flow .job-flow-labels li").filter((_, el) =>
        /Still at screening/.test($(el).text())
      )
      expect(item).toHaveLength(1)
      expect(item.find(".job-sw").hasClass("job-still")).toBe(true)
      expect(item.find(".job-sw").hasClass("job-stop")).toBe(false)
      expect($("#flow").text()).not.toContain("Stopped at screening")
      expect(
        $(".job-fv-bars tbody td")
          .map((_, el) => $(el).text())
          .get()
      ).toContain("Still at screening")
    },
    BUILD_MS
  )
})

describe("Given a build with the fixture data file", () => {
  let dir: string
  let $: cheerio.CheerioAPI
  const card = (title: string) =>
    $(".job-card").filter((_, el) => $(el).find("h3").text() === title)
  const main = () => $("main").text()

  beforeAll(() => {
    dir = buildSite(FIXTURE)
    built.push(dir)
    $ = cheerio.load(read(dir, "job-tracker/index.html"))
  }, BUILD_MS)

  it("Then the page is titled Job Tracker and can be found", () => {
    expect($("main h1").text()).toBe("Job Tracker")
    expect($("head title").text()).toBe("Job Tracker | DAO Wolf Den")
    expect($('meta[name="robots"]').length).toBe(0)
    expect(sitemaps(dir)).toContain("https://daowolf.com/job-tracker/")
    // The menu links to it from every page (see Navigation.test.ts); here, on its own page, it is the current one
    const link = $('.nav-list a[href="/job-tracker"]')
    expect(link.length).toBe(1)
    expect(link.text().replace(/\s+/g, " ").trim()).toBe("◔ Job Tracker")
    expect(link.attr("aria-current")).toBe("page")
  })

  it("Then the sections come in order", () => {
    expect(
      $("main h2")
        .map((_, el) => $(el).text())
        .get()
    ).toEqual([
      "The score",
      "Where does each application stand?",
      "How far did applications get?",
      "Heard nothing. Is it over?",
      "Is a fast reply a bad sign?",
      "Weekly notes",
      "Next stop: January",
    ])
  })

  it("Then every visual has a question, a bold answer with its number, and what it means", () => {
    expect($(".job-viz").length).toBe(4)
    $(".job-viz").each((_, el) => {
      expect($(el).find(".job-answer .job-key").length).toBeGreaterThan(0)
      expect($(el).find(".job-means").text()).toMatch(/^What it means .{20,}/)
    })
  })

  it("Then the score has a line, a bar with a cell per application, a key and four tiles each with its own note", () => {
    expect($(".job-score .job-line").text()).toBe(
      "16 applications sent since July 2026."
    )
    expect($(".job-bar .job-cell").length).toBe(16)
    expect($(".job-score-key li").length).toBe(4)
    expect($(".job-tile").length).toBe(4)
    expect($(".job-tiles").hasClass("job-tiles-4")).toBe(true)
    expect(
      $(".job-tile dt")
        .map((_, el) => $(el).text())
        .get()
    ).toEqual([
      "Fastest rejection 🏎️",
      "Slowest first reply 🐌",
      "Slowest rejection 🛤️",
      "Ghosted 👻",
    ])
    $(".job-tile").each((_, el) => {
      expect($(el).find(".job-note-text").text().length).toBeGreaterThan(10)
      // One value shape: a big token and a small unit
      expect($(el).find(".job-value small").length).toBe(1)
    })
    expect($(".job-score > p.job-def").text()).toBe(
      '11 of the 16 got a reply, even if it was a standard rejection. Automatic "we got your application" emails don\'t count.'
    )
    expect($(".job-footnote").text()).toBe("Updated November 2026.")
  })

  it("Then each tile title keeps its last word and its emoji together, and the words read as before", () => {
    const ends = $(".job-tile dt .job-tile-end")
      .map((_, el) => $(el).text())
      .get()
    expect(ends).toEqual([
      "rejection 🏎️",
      "reply 🐌",
      "rejection 🛤️",
      "Ghosted 👻",
    ])
    // The emoji stays decoration
    expect($(".job-tile dt .job-tile-end [aria-hidden='true']").length).toBe(4)
  })

  it("Then every emoji is hidden from screen readers and the words carry the meaning", () => {
    const emoji = /\p{Extended_Pictographic}/u
    expect($(".job-score [aria-hidden]").text()).toMatch(emoji)
    // Take the hidden spans out: no emoji is left in text a screen reader reads
    const clone = $(".job-score").clone()
    clone.find("[aria-hidden]").remove()
    expect(clone.text()).not.toMatch(emoji)
    expect(clone.text()).toContain("fizzled (rejected)")
    expect(clone.text()).toContain("Fastest rejection")
  })

  it("Then the bar is hidden from screen readers, and the key is its text version", () => {
    expect($(".job-bar").attr("aria-hidden")).toBe("true")
    expect($(".job-score-key").text()).toMatch(/7\s+fizzled \(rejected\)/)
  })

  it("Then the jump links are the new menu", () => {
    expect(
      $("nav.job-jump a")
        .map((_, el) => $(el).text())
        .get()
    ).toEqual([
      "Where things stand",
      "How far applications got",
      "Heard nothing?",
      "Is a fast reply a bad sign?",
      "Weekly notes",
      "What's next",
    ])
  })

  it("Then the intro says dashboard, not data, and that no new applications are being added", () => {
    const intro = $(".job-intro").text().replace(/\s+/g, " ")
    expect(intro).toContain(
      "I'm a product engineering leader, so of course my job search had a dashboard:"
    )
    expect(intro).toContain(
      "and shared it as I went. I've stopped applying, so no new applications will be added. You won't see company names"
    )
  })

  it("Then the page no longer has the open-to-work sentence or the closing booking block", () => {
    const html = read(dir, "job-tracker/index.html")
    expect(html).not.toMatch(/open to permanent, contract or consultancy work/i)
    expect(html).not.toMatch(/Book a chat|Work with me/)
    expect(html).not.toMatch(
      /Reserved for the right offer|Got a role in mind|Book an exploratory chat/i
    )
  })

  it("Then the closing section announces January and links to LinkedIn", () => {
    const section = $("section#book.job-cta")
    expect(section.find("h2").text()).toBe("Next stop: January")
    expect(section.find("p").text().replace(/\s+/g, " ")).toBe(
      "An exciting opportunity starts in January 2027: working with a great company, in an area I'm excited and passionate about. It came through my network, and I still had to pitch for it. More to follow soon."
    )
    const button = section.find("a.btn.btn-primary")
    expect(button.length).toBe(1)
    expect(button.text().trim()).toBe("Connect on LinkedIn")
    expect(button.attr("href")).toBe("https://www.linkedin.com/in/daowolf/")
  })

  it("Then the page description says a new opportunity starts in January", () => {
    expect($('meta[name="description"]').attr("content")).toBe(
      `${AUTHOR_NAME}'s job search in public: the numbers, the lessons and where each application stands. A new opportunity starts in January 2027.`
    )
  })

  it("Then the score section gives the full count: the board's totals plus the fixed offsets", () => {
    const { stats } = fixtureData()
    const o = FULL_COUNT_OFFSETS
    expect($(".job-score .job-fullcount").text().replace(/\s+/g, " ")).toBe(
      `Counting everything in my records: ${stats.applications + o.applications} applications, ${stats.reached_interview + o.reached_interview} reached an interview or further, ${stats.final_rounds + o.final_rounds} final rounds and ${stats.offers + o.offers} offers.`
    )
  })

  it("Then nobody has to read the words median or human, or a placeholder", () => {
    expect(main()).not.toMatch(/median|human|placeholder/i)
    expect(
      fs.readFileSync(path.join(dir, "job-tracker/index.html"), "utf-8")
    ).not.toMatch(/placeholder|median/i)
  })

  it("Then the jump links reach every section", () => {
    const targets = $("nav.job-jump a")
      .map((_, el) => $(el).attr("href"))
      .get()
    expect(targets).toEqual([
      "#pipeline",
      "#flow",
      "#wait",
      "#scatter",
      "#notes",
      "#book",
    ])
    for (const href of targets) expect($(href).length).toBe(1)
  })

  it("Then each radio group is a fieldset with a legend, and the pipeline reads plainly", () => {
    expect($("fieldset").length).toBe(2)
    $("fieldset").each((_, el) =>
      expect($(el).children("legend").text().length).toBeGreaterThan(5)
    )
    expect($(".job-instruction").text()).toBe(
      "Pick a stage to see the applications that have got no further."
    )
    expect($(".job-caption").text()).toBe("Furthest stage reached")
    expect($("#pipeline .job-means").text()).not.toContain("Pick a stage")
    expect($("#pipeline .job-means").text()).toMatch(
      /Most are waiting to hear anything at all: 4 of the 5 in flight/
    )
  })

  it("Then the reply section is two rows of dots, with no key to decode and no job title anywhere", () => {
    expect($("#scatter .job-key-list").length).toBe(0)
    expect($("#scatter [data-tip]").length).toBe(0)
    expect($("#scatter [data-readout]").length).toBe(0)
    expect($("#scatter svg.job-rp-wide .job-rp-label").length).toBe(2)
    // wide and narrow drawings, one dot per application with a date
    expect($("#scatter svg.job-rp-wide circle").length).toBe(4 + 6)
    expect($("#scatter svg.job-rp-narrow circle").length).toBe(4 + 6)
    expect($("#scatter svg text").text()).toContain(
      "Days from applying to the first reply"
    )
    const section = $("#scatter").html()!
    for (const c of fixtureData().applications)
      expect(section).not.toContain(c.title)
    expect($("#scatter .job-caveat").text()).toBe(
      "For 4 of the 11 replies, the first reply was the rejection. Only 7 moved forward, so this is a first look, not a rule."
    )
  })

  it("Then the pipeline opens on Interview and lists every card", () => {
    expect($("#pl-interview").attr("checked")).toBeDefined()
    expect($("label.job-stage").length).toBe(5)
    expect($(".pl-applied .job-card").length).toBe(9)
    expect($(".pl-interview .job-card").length).toBe(3)
    expect($(".job-card[hidden]").length).toBe(0) // without JavaScript every card shows
    expect($(".pl-applied").is("[data-pager]")).toBe(true)
    expect($(".pl-interview").is("[data-pager]")).toBe(false)
  })

  it("Then an Offer column that has a card has no reserved card beside it", () => {
    expect($(".pl-offer .job-card").length).toBe(1)
    expect($(".job-reserve").length).toBe(0)
  })

  it("Then a rejected card has the crash icon and its text label", () => {
    expect(card("Director of Engineering").find("use").attr("href")).toBe(
      "#rk-crash"
    )
    expect(card("Director of Engineering").text()).toContain("Rejected")
    expect(card("Head of Engineering").find("use").attr("href")).toBe(
      "#rk-live"
    )
    expect(card("Principal Engineer").find("use").attr("href")).toBe("#rk-star")
    expect(card("Lead Engineer").find("use").attr("href")).toBe("#rk-closed")
  })

  it("Then each ended card uses its own word, and none says it was decided", () => {
    expect(card("Principal Engineer").text()).toContain(
      "I gave up after 40 days"
    )
    expect(card("Lead Engineer").text()).toContain(
      "No reply after 95 days, so I gave up"
    )
    expect(card("Lead Engineer").text()).toContain("Lost in space")
    expect(card("Head of Engineering").text()).toContain("In flight")
    $(".job-card-closed").each((_, el) =>
      expect($(el).text()).not.toMatch(/decided/i)
    )
    expect(card("Director of Engineering").text()).toContain(
      "Rejected 22 days after I applied"
    )
  })

  it("Then each flow column has a thin guide down to its labels", () => {
    expect($("#flow svg line.job-guide").length).toBe(6)
    expect($("#flow .job-flow-labels ul").length).toBe(6)
  })

  it("Then the flow has a Bars table with a row per band and one marked biggest drop", () => {
    expect($(".job-fv-bars tbody tr").length).toBe(10)
    expect(
      $(".job-fv-bars")
        .text()
        .match(/biggest drop/g)
    ).toHaveLength(1)
    expect($(".job-fv-bars").text()).toContain("(biggest drop)")
    expect($("#flow .job-flow-labels em").text()).toBe("biggest drop")
    expect($("#flow").text()).not.toContain("confirmed drop")
    expect($("#fv-flow").attr("checked")).toBeDefined()
    // The aside about numbers that can change is gone, plural and singular
    expect($("#flow").text()).not.toMatch(/can change|Rejections can't/)
    expect($("#flow .job-aside").length).toBe(1)
    expect($("#flow .job-aside").text()).toBe(
      "Very small strips are drawn a little wider than their count so they stay visible; the labels carry the real numbers."
    )
  })

  it("Then a side node that holds a live application says so, in the labels and the table", () => {
    const labels = $("#flow .job-flow-labels li")
      .map((_, el) => $(el).text())
      .get()
      .join("|")
    // The fixture has a live application beside two that ended at the interview stage
    expect(labels).toContain("Stopped or still at interview")
    expect(labels).not.toContain("Stopped at interview")
    expect(labels).toContain("Stopped at screening")
    expect($(".job-fv-bars").text()).toContain("Stopped or still at interview")
  })

  it("Then the reply chart has a text table of its numbers, and the wait rows are their own text", () => {
    expect($("#scatter table.job-sr tbody tr").length).toBeGreaterThan(1)
    expect($("#wait .job-wait-text").first().text()).toMatch(
      /^\d+ got a reply later, \d+ still in flight, I gave up on \d+$/
    )
    expect($("#wait .job-wait-cells").attr("aria-hidden")).toBe("true")
    expect($("#wait .job-answer").text()).toBe(
      "After 6 days, nothing has come back."
    )
    // The last row is the slowest first reply, and says so; the count follows it
    expect($("#wait .job-wait-label").last().text()).toMatch(
      /^No reply after 6 days, my slowest first reply \(\d+ applications?\)$/
    )
    expect($("#scatter .job-answer").text()).toBe(
      "Not in my search. Good news and bad news both turned up quickly: 3 of the 4 first-reply rejections with dates came within 4 days, and so did 4 of the 6 that moved forward."
    )
  })

  it("Then the menu and labels use the new words, and the retired ones appear nowhere in the page's own sentences", () => {
    // The weekly note and each card's story are published text, not the page's own sentences
    const own = $("main").clone()
    own.find(".job-note, .job-story, .job-sr").remove()
    const text = own.text()
    expect(text).not.toMatch(/\bnoes\b/i)
    expect(text).not.toMatch(/stopped waiting for/i)
    expect(text).not.toMatch(/\blive\b/i)
    expect(text).not.toMatch(/kept talking/i)
    // The Ghosted tile counts cards with no day count instead of saying how many have no exact date
    expect(text).not.toMatch(/no exact date/i)
    // Retired on 8 November 2026
    expect(text).not.toMatch(/slowest reply of all/i)
    expect(text).not.toMatch(/small bands/i)
    expect(text).not.toMatch(/as it happens/i)
    expect(text).toContain("my slowest first reply")
    expect(text).not.toMatch(/Day counts are as of/)
    // The capital I beside a number reads as 1 ("6 I gave up on" as 61)
    expect(text).not.toMatch(/\d I /)
    // "no thanks" is allowed
    expect(text).toContain('"no thanks"')
    expect(text).toContain("Show 6 more")
    expect(text).not.toMatch(/Launch \d more/)
  })

  // The text as the page shows it: blocks (paragraphs) of lines, rebuilt from the markup
  const shown = (el: cheerio.Cheerio<any>) =>
    el
      .find(".job-block")
      .map((_, block) =>
        $(block)
          .find(".job-line")
          .map((_, line) => $(line).text())
          .get()
          .join("\n")
      )
      .get()
      .join("\n\n")

  it("Then the newest note comes first and its text is shown as text", () => {
    expect($(".job-note h3").first().text()).toBe("Fixture note: a quiet week")
    const body = $(".job-note .job-text").first()
    expect(shown(body)).toBe(fixtureData().notes[0].body)
    expect(body.find("b, i, script").length).toBe(0)
  })

  it("Then a link in a note is only the web address, and a javascript: string is text", () => {
    const links = $(".job-note .job-text").first().find("a")
    expect(links.length).toBe(3)
    links.each((_, el) => {
      expect($(el).attr("href")).toBe($(el).text())
      expect($(el).attr("rel")).toBe("noopener noreferrer")
    })
    expect($('a[href^="javascript"]').length).toBe(0)
  })

  it("Then a closed card with a story shows it as text", () => {
    expect(shown(card("Director of Engineering").find(".job-text"))).toBe(
      fixtureData().applications[2].story
    )
  })

  it("Then card dates are months only", () => {
    expect(card("Head of Engineering").text()).toContain("October 2026")
    expect(main()).not.toMatch(/\d{4}-\d{2}/)
  })

  it("Then the link preview has a 1200 by 630 share image and says what it shows", () => {
    const image = new URL($('meta[property="og:image"]').attr("content")!)
    const png = fs.readFileSync(path.join(dir, image.pathname))
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630])
    expect(
      $('meta[property="og:image:alt"]').attr("content")!.length
    ).toBeGreaterThan(40)
  })

  it("Then the LinkedIn link is a button, nothing is embedded, and no script comes from elsewhere", () => {
    expect(
      $(
        '.job-cta a.btn.btn-primary[href="https://www.linkedin.com/in/daowolf/"]'
      ).length
    ).toBe(1)
    expect($("iframe").length).toBe(0)
    $("script[src]").each((_, el) =>
      expect($(el).attr("src")).toMatch(/^\/_astro\//)
    )
  })

  it("Then it does not link to blog posts", () => {
    expect($("main a[href*='/blog']").length).toBe(0)
  })
})
