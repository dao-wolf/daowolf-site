import { describe, it, expect } from "vitest"
import {
  WORDS_PER_MINUTE,
  countWords,
  postReadingMinutes,
  readingMinutes,
  readingTimeLabel,
} from "../lib/readingTime"

describe("Reading time (unit)", () => {
  describe("Given the words-per-minute rate", () => {
    it("Then it is a named constant of 230, the rate the sketch used", () => {
      expect(WORDS_PER_MINUTE).toBe(230)
    })
  })

  describe("Given a post's text", () => {
    it("When it is empty, Then it has no words", () => {
      expect(countWords("")).toBe(0)
      expect(countWords("  \n\n ")).toBe(0)
    })

    it("When it is plain prose, Then each word counts once, across lines", () => {
      expect(countWords("One two  three\nfour\n\nfive")).toBe(5)
    })

    it("When markdown marks stand alone, Then they are not words", () => {
      expect(countWords("# Heading\n\n- item\n* item\n> quote\n---\n—")).toBe(4)
    })

    it("When a word has punctuation or an apostrophe, Then it is one word", () => {
      expect(countWords("It's well-known, isn't it?")).toBe(4)
    })

    it("When a token is only an emoji, Then it is not a word", () => {
      expect(countWords("🛠️ Building 🚀")).toBe(1)
    })

    it("When a link has text and an address, Then only the text counts", () => {
      expect(
        countWords("See [the playbook page](https://daowolf.com/a/b/c) now")
      ).toBe(5)
    })

    it("When an image is embedded, Then neither its alt text nor its address counts", () => {
      expect(
        countWords("Before ![A long alt text here](/img/a.png) after")
      ).toBe(2)
    })

    it("When MDX imports or exports, Then those lines are not text", () => {
      const source = [
        'import FoldOut from "../../components/FoldOut.astro"',
        "export const meta = { a: 1 }",
        "",
        "Real words here",
      ].join("\n")
      expect(countWords(source)).toBe(3)
    })

    it("When a component wraps text, Then its tag and attributes are dropped and the text inside counts", () => {
      expect(
        countWords(
          '<FoldOut label="A stand-in question?">Here are five stand-in words</FoldOut>'
        )
      ).toBe(5)
    })

    it("When a comparison uses a bare < or >, Then the words around it are kept", () => {
      expect(countWords("if a < b and c > d then stop")).toBe(8)
    })

    it("When there are HTML or MDX comments, Then their text is dropped, over several lines too", () => {
      const source =
        "keep <!-- hidden\nacross lines --> this {/* and not this */} too"
      expect(countWords(source)).toBe(3)
    })

    it("When there are several comments, Then each is dropped on its own and the words between them are kept", () => {
      expect(countWords("a <!-- x --> keep these words <!-- y --> b")).toBe(5)
      expect(countWords("a {/* x */} keep these words {/* y */} b")).toBe(5)
    })

    it("When markup sits right against words, Then it separates them instead of joining them", () => {
      expect(countWords("one<!-- c -->two")).toBe(2)
      expect(countWords("one{/* c */}two")).toBe(2)
      expect(countWords("before![alt](/a.png)after")).toBe(2)
      expect(countWords("one<b>two</b>three")).toBe(3)
    })

    it("When a link has a title or the address ends the line, Then neither is read", () => {
      expect(countWords("[a](https://x.y 'one two three')")).toBe(1)
      expect(countWords("[abc](https://x.y 'one two') [def](u 'a b')")).toBe(2)
    })

    it("When an import or export is indented, Then it is still dropped", () => {
      expect(countWords("  import X from './x'\n\tword")).toBe(1)
      expect(countWords("   export const a = 1")).toBe(0)
    })

    it("When the word import is inside a sentence or another word, Then it is read", () => {
      expect(countWords("We import data from here")).toBe(5)
      expect(countWords("reimport it\nimportant news")).toBe(4)
    })

    it("When a fence is indented, Then it is dropped; when backticks sit mid-line, Then the line is read", () => {
      expect(countWords("  ```ts\ncode here\n  ```")).toBe(2)
      expect(countWords("inline ```x y``` words here")).toBe(5)
    })

    it("When a code fence has a language, Then the fence line is not text but the code inside is", () => {
      expect(countWords("```ts\nconst a = 1\n```")).toBe(3)
      expect(countWords("~~~\nrun it\n~~~")).toBe(2)
    })
  })

  describe("Given a word count", () => {
    it("When it is one minute's worth or less, Then it reads as 1 minute, never 0", () => {
      expect(readingMinutes(0)).toBe(1)
      expect(readingMinutes(1)).toBe(1)
      expect(readingMinutes(230)).toBe(1)
    })

    it("When it falls between minutes, Then it rounds to the nearest", () => {
      expect(readingMinutes(344)).toBe(1) // 1.495
      expect(readingMinutes(345)).toBe(2) // 1.5
      expect(readingMinutes(994)).toBe(4) // the sketch's older post
      expect(readingMinutes(3300)).toBe(14) // the sketch's new post
    })

    it("When a rate is given, Then it is used instead of the default", () => {
      expect(readingMinutes(1000, 100)).toBe(10)
    })

    it("When a post's body is missing, Then it reads as 1 minute; otherwise from its text", () => {
      expect(postReadingMinutes(undefined)).toBe(1)
      expect(postReadingMinutes("")).toBe(1)
      expect(postReadingMinutes("word ".repeat(460))).toBe(2)
      expect(postReadingMinutes("word ".repeat(2300))).toBe(10)
    })

    it("Then it is shown as 'N min read'", () => {
      expect(readingTimeLabel(14)).toBe("14 min read")
      expect(readingTimeLabel(1)).toBe("1 min read")
    })
  })
})
