import { describe, it, expect } from "vitest"
import { textBlocks } from "../data/jobText"

const lines = (text: string) =>
  textBlocks(text).map(b => b.lines.map(l => l.parts.map(p => p.text).join("")))

describe("Given plain text from the data file", () => {
  it("Then blank lines split it into blocks and newlines into lines", () => {
    expect(lines("a\nb\n\nc\r\n\r\nd")).toEqual([["a", "b"], ["c"], ["d"]])
  })

  it("Then the first line of a multi-line block is a heading only if it is short", () => {
    const [short, long, single] = textBlocks(
      `Short\nx\n\n${"y".repeat(41)}\nx\n\nAlone`
    )
    expect(short.lines.map(l => l.head)).toEqual([true, false])
    expect(long.lines.map(l => l.head)).toEqual([false, false])
    expect(single.lines[0].head).toBe(false)
  })

  it("Then lines starting with a dash and a space are bullets", () => {
    expect(
      textBlocks("x\n- a\n-b")
        .at(0)!
        .lines.map(l => l.bullet)
    ).toEqual([false, true, false])
  })

  it("Then a block starting with Sources: is marked", () => {
    expect(textBlocks("Sources:\nx")[0].sources).toBe(true)
    expect(textBlocks("Not sources:\nx")[0].sources).toBe(false)
  })

  it("Then only an http or https address becomes a link, without trailing punctuation", () => {
    const [
      {
        lines: [line],
      },
    ] = textBlocks(
      "see https://a.org/x, or http://b.org. javascript:alert(1) ftp://c.org"
    )
    expect(line.parts).toEqual([
      { text: "see " },
      { text: "https://a.org/x", href: "https://a.org/x" },
      { text: ", or " },
      { text: "http://b.org", href: "http://b.org" },
      { text: ". javascript:alert(1) ftp://c.org" },
    ])
  })

  it("Then markup characters stay as text", () => {
    expect(lines("<b>x</b> & &amp;")).toEqual([["<b>x</b> & &amp;"]])
  })

  describe("Given an address that is a LinkedIn post", () => {
    const part = (text: string) =>
      textBlocks(text)[0].lines[0].parts.find(p => p.href)!

    it.each([
      "https://www.linkedin.com/posts/oleg-desantis_hiring-activity-123-abcd",
      "https://linkedin.com/posts/oleg_x-123?utm_source=share&utm_medium=member_desktop",
      "https://www.linkedin.com/feed/update/urn:li:activity:7123456789012345678/",
      "http://www.linkedin.com/feed/update/urn:li:share:123#top",
    ])(
      "Then %s reads See the post on LinkedIn and links to the address as it is",
      url => {
        expect(part(`read ${url}`)).toEqual({
          text: "See the post on LinkedIn",
          href: url,
        })
      }
    )

    it("Then trailing punctuation stays outside the link and is shown as text", () => {
      const [
        {
          lines: [line],
        },
      ] = textBlocks("See https://www.linkedin.com/posts/x_y-1.")
      expect(line.parts).toEqual([
        { text: "See " },
        {
          text: "See the post on LinkedIn",
          href: "https://www.linkedin.com/posts/x_y-1",
        },
        { text: "." },
      ])
    })

    it.each([
      "https://www.linkedin.com/in/oleg-desantis",
      "https://www.linkedin.com/company/example/posts/",
      "https://lnkd.in/abc123",
      "https://uk.linkedin.com/posts/x-1",
      "https://www.linkedin.com.example.org/posts/x-1",
      "https://notlinkedin.com/posts/x-1",
      "https://example.org/posts/x-1",
      "https://www.example.org/story",
    ])("Then %s keeps the address as its own text", url => {
      expect(part(`see ${url}`)).toEqual({ text: url, href: url })
    })
  })
})
