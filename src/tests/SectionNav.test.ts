import { describe, it, expect } from "vitest"
import {
  READING_POINT,
  buildSections,
  counterText,
  currentIndex,
  dotsLit,
  fillWidth,
  isAtEnd,
  keepInView,
  leadingEmoji,
  minutesLeft,
  readProgress,
  type Heading,
} from "../lib/sectionNav"

const h = (
  depth: number,
  text: string,
  slug = text.toLowerCase()
): Heading => ({
  depth,
  slug,
  text,
})

const HEADINGS: Heading[] = [
  h(2, "🛠️ The setting", "setting"),
  h(2, "💡 First part: the idea", "first"),
  h(3, "🔁 A sub-section", "sub"),
  h(2, "🔍 Second part: the problem", "second"),
]

describe("Section navigation (unit)", () => {
  describe("Given a heading with a leading emoji", () => {
    it("Then the emoji is found, with its variation selector", () => {
      expect(leadingEmoji("🛠️ Building")).toBe("🛠️")
      expect(leadingEmoji("💡 First")).toBe("💡")
    })

    it("Then a joined emoji sequence stays whole", () => {
      expect(leadingEmoji("👩‍💻 Coding")).toBe("👩‍💻")
    })

    it("Then a skin tone stays part of the emoji, also inside a joined sequence", () => {
      expect(leadingEmoji("👍🏽 Thumbs")).toBe("👍🏽")
      expect(leadingEmoji("👩🏽‍💻 Coding")).toBe("👩🏽‍💻")
    })

    it("Then a sequence with two joiners stays whole", () => {
      expect(leadingEmoji("👨‍👩‍👧 Family")).toBe("👨‍👩‍👧")
    })

    it("Then a heading without one has none, and so does one with the emoji later", () => {
      expect(leadingEmoji("Plain heading")).toBe("")
      expect(leadingEmoji("Heading 🚀 rocket")).toBe("")
      expect(leadingEmoji("")).toBe("")
    })

    it("Then a leading digit or # is not an emoji", () => {
      expect(leadingEmoji("1 first")).toBe("")
      expect(leadingEmoji("#hash")).toBe("")
    })
  })

  describe("Given a post's headings", () => {
    it("When there are no labels, Then each H2 is a section titled by its heading, and H3s are left out", () => {
      expect(buildSections(HEADINGS)).toEqual([
        {
          id: "setting",
          title: "🛠️ The setting",
          label: "🛠️ The setting",
        },
        {
          id: "first",
          title: "💡 First part: the idea",
          label: "💡 First part: the idea",
        },
        {
          id: "second",
          title: "🔍 Second part: the problem",
          label: "🔍 Second part: the problem",
        },
      ])
    })

    it("When short labels are given, Then each pill is the heading's emoji plus the label, and no other emoji", () => {
      const sections = buildSections(HEADINGS, ["Setting", "First", "Second"])
      expect(sections.map(s => s.label)).toEqual([
        "🛠️ Setting",
        "💡 First",
        "🔍 Second",
      ])
      expect(sections.map(s => s.id)).toEqual(["setting", "first", "second"])
    })

    it("When a label is blank, Then that pill falls back to the full heading text", () => {
      const sections = buildSections(HEADINGS, ["Setting", "", "  "])
      expect(sections[0].label).toBe("🛠️ Setting")
      expect(sections[1].label).toBe("💡 First part: the idea")
      expect(sections[2].label).toBe("🔍 Second part: the problem")
    })

    it("When a label already starts with an emoji, Then none is added", () => {
      const sections = buildSections(HEADINGS, ["🧰 Tools", "First", "Second"])
      expect(sections[0].label).toBe("🧰 Tools")
    })

    it("When a heading has no emoji, Then its label is used as written", () => {
      const sections = buildSections([h(2, "Plain", "plain")], ["Short"])
      expect(sections[0].label).toBe("Short")
    })

    it("When labels are trimmed, Then stray spaces go", () => {
      const sections = buildSections(HEADINGS, [
        "  Setting ",
        "First",
        "Second",
      ])
      expect(sections[0].label).toBe("🛠️ Setting")
    })

    it("When the number of labels differs from the H2s, Then the build fails and says so", () => {
      expect(() => buildSections(HEADINGS, ["Only", "Two"])).toThrow(
        /sectionLabels has 2 entries but the post has 3 H2 headings/
      )
    })

    it("When there are more labels than H2s, Then the build fails too", () => {
      expect(() =>
        buildSections([h(2, "One", "one")], ["First", "Second"])
      ).toThrow(/sectionLabels has 2 entries but the post has 1 H2 headings/)
    })

    it("When there is no H2 at all, Then the build fails, so a post cannot opt in with nothing to show", () => {
      expect(() => buildSections([h(3, "Only a sub-heading")])).toThrow(
        /at least one H2/
      )
    })
  })

  describe("Given the scroll position", () => {
    it("When the page is within 2px of its end, Then it is at the end", () => {
      expect(isAtEnd(998, 1000)).toBe(true)
      expect(isAtEnd(1000, 1000)).toBe(true)
      expect(isAtEnd(997, 1000)).toBe(false)
    })

    it("When the line is above every heading, Then the first section is current", () => {
      expect(currentIndex([500, 900, 1400], 100)).toBe(0)
    })

    it("When the line passes a heading, Then that section is current, and the heading's own position counts", () => {
      expect(currentIndex([500, 900, 1400], 500)).toBe(0)
      expect(currentIndex([500, 900, 1400], 899)).toBe(0)
      expect(currentIndex([500, 900, 1400], 900)).toBe(1)
      expect(currentIndex([500, 900, 1400], 5000)).toBe(2)
    })

    it("When the page is at its end, Then the last section is current even if its heading never reached the line", () => {
      expect(currentIndex([500, 900, 1400], 1000, true)).toBe(2)
    })
  })

  describe("Given reading progress", () => {
    const base = {
      scrollY: 0,
      viewportHeight: 1000,
      bodyTop: 400,
      bodyHeight: 6000,
      maxScroll: 7000,
      atEnd: false,
    }

    it("Then the reading point is 30% down the screen", () => {
      expect(READING_POINT).toBe(0.3)
    })

    it("When the body has not reached the reading point, Then progress is 0", () => {
      expect(readProgress(base)).toBe(0)
    })

    it("When partway through, Then progress is the share of the body above the reading point", () => {
      // reading point at 400 + 3000 = body 3000 of 6000
      expect(readProgress({ ...base, scrollY: 3100 })).toBeCloseTo(0.5, 5)
    })

    it("When the page ends before the body's last line could reach the reading point, Then the end of the page is 100%", () => {
      // body ends 400 + 6000 = 6400 but the page stops at scroll 5000: span is 5000 + 300 - 400 = 4900
      const p = readProgress({ ...base, maxScroll: 5000, scrollY: 5000 })
      expect(p).toBe(1)
    })

    it("When the page is at its end, Then progress is 1 whatever else", () => {
      expect(readProgress({ ...base, atEnd: true })).toBe(1)
    })

    it("When the body is shorter than the page, Then progress stops at 1", () => {
      expect(readProgress({ ...base, bodyHeight: 1000, scrollY: 5000 })).toBe(1)
    })

    it("When the body is empty, Then it does not divide by zero: progress is exactly 0", () => {
      // reach is -100 and so is the span: without the guard the ratio is 1
      expect(readProgress({ ...base, bodyHeight: 0, maxScroll: 0 })).toBe(0)
      // reach and done are both 0 over a span of 0: NaN without the guard
      expect(
        readProgress({
          ...base,
          bodyTop: 300,
          bodyHeight: 0,
          maxScroll: 0,
          scrollY: 0,
        })
      ).toBe(0)
    })

    it("Then the minutes left shrink with progress, never below 1 until the end", () => {
      expect(minutesLeft(14, 0)).toBe(14)
      expect(minutesLeft(14, 0.5)).toBe(7)
      expect(minutesLeft(14, 0.99)).toBe(1)
      expect(minutesLeft(14, 1)).toBe(1)
    })

    it("Then the minutes left are rounded to the nearest, not up or down", () => {
      expect(minutesLeft(14, 0.04)).toBe(13) // 13.44
      expect(minutesLeft(14, 0.1)).toBe(13) // 12.6
      expect(minutesLeft(14, 0.8)).toBe(3) // 2.8
    })

    it("Then the counter reads 'N of M · X min left', and 'done' at the very end", () => {
      expect(counterText(0, 6, 14, false)).toBe("1 of 6 · 14 min left")
      expect(counterText(4, 6, 3, false)).toBe("5 of 6 · 3 min left")
      expect(counterText(5, 6, 1, true)).toBe("6 of 6 · done")
    })
  })

  describe("Given the bar under the pills", () => {
    const tops = [500, 1500, 2500]
    const centres = [50, 150, 260]
    const laneWidth = 320
    const base = {
      tops,
      centres,
      laneWidth,
      bodyTop: 300,
      endLine: 3500,
      atEnd: false,
    }

    it("When the line is above the first heading, Then the fill grows towards the first dot", () => {
      expect(fillWidth({ ...base, line: 300 })).toBe(0)
      expect(fillWidth({ ...base, line: 400 })).toBeCloseTo(25, 5) // halfway to dot 1
      expect(fillWidth({ ...base, line: 499 })).toBeCloseTo(50 * (199 / 200), 5)
    })

    it("When the line is on a heading, Then the fill reaches exactly that dot", () => {
      expect(fillWidth({ ...base, line: 500 })).toBe(50)
      expect(fillWidth({ ...base, line: 1500 })).toBe(150)
      expect(fillWidth({ ...base, line: 2500 })).toBe(260)
    })

    it("When the line is between headings, Then the fill runs from pill to pill", () => {
      expect(fillWidth({ ...base, line: 1000 })).toBeCloseTo(100, 5)
      expect(fillWidth({ ...base, line: 2000 })).toBeCloseTo(205, 5)
    })

    it("When the line is past the last heading, Then the fill runs on to the end of the bar and stops there", () => {
      expect(fillWidth({ ...base, line: 3000 })).toBeCloseTo(290, 5)
      expect(fillWidth({ ...base, line: 3500 })).toBe(320)
      expect(fillWidth({ ...base, line: 9000 })).toBe(320)
    })

    it("When the first heading starts the body and the line is on it, Then the first dot is reached at once", () => {
      expect(fillWidth({ ...base, bodyTop: 500, line: 500 })).toBe(50)
    })

    it("When the page is at its end, Then the bar is completely full", () => {
      expect(fillWidth({ ...base, line: 100, atEnd: true })).toBe(320)
    })

    it("When the first heading starts the body, Then there is no division by zero", () => {
      const x = fillWidth({ ...base, bodyTop: 500, line: 400 })
      expect(x).toBe(0)
      expect(Number.isFinite(x)).toBe(true)
    })

    it("When the first heading is above the body's top, Then the fill stays empty instead of jumping", () => {
      // 400 is above the heading at 500, which is above the body at 600: without the guard this reads as 2, then 1
      expect(fillWidth({ ...base, bodyTop: 600, line: 400 })).toBe(0)
    })

    it("When the last heading is also where the readable end is, Then there is no division by zero", () => {
      // 0 over 0 without the guard
      expect(fillWidth({ ...base, endLine: 2500, line: 2500 })).toBe(260)
      expect(fillWidth({ ...base, endLine: 2500, line: 2600 })).toBe(320)
    })

    it("Then a dot is lit once the fill has reached it", () => {
      expect(dotsLit(centres, 0)).toEqual([false, false, false])
      expect(dotsLit(centres, 49.4)).toEqual([false, false, false])
      expect(dotsLit(centres, 49.5)).toEqual([true, false, false])
      expect(dotsLit(centres, 49.6)).toEqual([true, false, false])
      expect(dotsLit(centres, 150)).toEqual([true, true, false])
      expect(dotsLit(centres, 320)).toEqual([true, true, true])
    })
  })

  describe("Given the sideways row of pills on a phone", () => {
    const view = { scrollLeft: 100, clientWidth: 300 }

    it("When the pill is fully in view with room to spare, Then the row stays where it is", () => {
      expect(keepInView({ left: 150, width: 80 }, view, 16)).toBeNull()
    })

    it("When the pill is cut off on the left, Then the row scrolls so it has the padding", () => {
      expect(keepInView({ left: 60, width: 80 }, view, 16)).toBe(44)
    })

    it("When the pill is cut off on the right, Then the row scrolls so its right edge has the padding", () => {
      expect(keepInView({ left: 350, width: 90 }, view, 16)).toBe(156)
    })

    it("When the pill is right at an edge with less than the padding, Then it still scrolls", () => {
      expect(keepInView({ left: 110, width: 80 }, view, 16)).toBe(94)
      expect(keepInView({ left: 300, width: 90 }, view, 16)).toBe(106)
    })

    it("When the pill is exactly at the padding from an edge, Then the row stays where it is", () => {
      expect(keepInView({ left: 116, width: 80 }, view, 16)).toBeNull()
      expect(keepInView({ left: 304, width: 80 }, view, 16)).toBeNull()
    })

    it("When the pill is wider than the row, Then its start is shown and the row stays put once it is", () => {
      const wide = { left: 100, width: 500 }
      expect(keepInView(wide, { scrollLeft: 0, clientWidth: 300 }, 12)).toBe(88)
      expect(
        keepInView(wide, { scrollLeft: 88, clientWidth: 300 }, 12)
      ).toBeNull()
      expect(keepInView(wide, { scrollLeft: 312, clientWidth: 300 }, 12)).toBe(
        88
      )
    })

    it("When the pill fits the row only without its padding, Then it counts as wider than the row", () => {
      // 280 + 2 * 16 is more than 300, and 280 + 16 is not
      expect(
        keepInView(
          { left: 100, width: 280 },
          { scrollLeft: 0, clientWidth: 300 },
          16
        )
      ).toBe(84)
    })

    it("When the pill is near the very start, Then the row never scrolls below 0", () => {
      expect(keepInView({ left: 4, width: 80 }, view, 16)).toBe(0)
    })
  })
})
