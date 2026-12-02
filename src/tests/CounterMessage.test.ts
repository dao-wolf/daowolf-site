import { describe, it, expect } from "vitest"
import {
  COUNTER_PATH,
  DEVICES,
  EVENTS,
  FIXED_PATHS,
  MAX_QUERY_LENGTH,
  buildCounterQuery,
  counterUrl,
  isPagePath,
  parseQuery,
  referrerName,
  validatePairs,
  validateQuery,
} from "../lib/counterMessage.mjs"

const GOOD = "t=view&p=/blog/my-post/&r=www.linkedin.com&d=mobile"
const BASE = "t=view&p=/&d=mobile"
// A query of exactly the cap, whose last field is a referrer made of filler.
const AT_CAP = `${BASE}&r=${"a".repeat(MAX_QUERY_LENGTH - BASE.length - 3)}`

// Rows of "input expected", split on the first space, for the tables below.
const rows = (table: string) =>
  table
    .trim()
    .split("\n")
    .map(line => line.trim().split(" "))

describe("Counter message (unit)", () => {
  describe("Given a well-formed request", () => {
    it("Then it is accepted and read into one message", () => {
      expect(validateQuery(GOOD)).toEqual({
        ok: true,
        message: {
          event: "view",
          path: "/blog/my-post/",
          referrer: "linkedin",
          device: "mobile",
        },
      })
    })

    it("Then the referrer may be left out, which counts as direct", () => {
      expect(validateQuery("t=view&p=/&d=desktop")).toEqual({
        ok: true,
        message: {
          event: "view",
          path: "/",
          referrer: "direct",
          device: "desktop",
        },
      })
    })

    it("Then each slash of the path may come as %2F or raw, with the same result", () => {
      const raw = validateQuery("t=view&p=/blog/category/ai-and-me/&d=mobile")
      expect(raw).toMatchObject({
        ok: true,
        message: { path: "/blog/category/ai-and-me/" },
      })
      for (const p of [
        "%2Fblog%2Fcategory%2Fai-and-me%2F",
        "/blog%2Fcategory/ai-and-me%2F",
      ])
        expect(validateQuery(`t=view&p=${p}&d=mobile`)).toEqual(raw)
    })

    it("Then every event and device is accepted, and there are no others", () => {
      expect([...EVENTS]).toEqual(["view", "check"])
      expect([...DEVICES]).toEqual(["mobile", "tablet", "desktop"])
      for (const t of EVENTS)
        for (const d of DEVICES)
          expect(validateQuery(`t=${t}&p=/&d=${d}`).ok).toBe(true)
    })
  })

  describe("Given a request that breaks a rule (test 5)", () => {
    // Each is turned away for the reason beside it: a fixed word, never part of the input.
    it.each(
      rows(`
        t=view&p=/&d=mobile&x=1 key
        t=view&p=/&d=mobile&d=mobile key
        t=view&p=/&d=mobile&flag key
        t=view&p=/&d=mobile&=1 key
        t=view&&p=/&d=mobile key
        p=/&d=mobile missing
        t=view&d=mobile missing
        t=view&p=/ missing
        _ missing
        t=evil&p=/&d=mobile event
        t=View&p=/&d=mobile event
        t=view&p=/&d=watch device
        t=view&p=/not-a-page&d=mobile path
        t=view&p=/blog/x?y=1&d=mobile path
        t=view&p=/blog/x&d=mobile path
        t=view&p=/Blog/&d=mobile path
        t=view&p=//evil.com/&d=mobile path
        t=view&p=/blog/../&d=mobile path
        t=view&p=%2fblog%2f&d=mobile path
        t=view&p=%252Fblog%252F&d=mobile path
        t=view&p=%2F%2Fevil.com%2F&d=mobile path
        t=view&p=%2Fblog%2F%00&d=mobile path
        t=view&p=%2Fblog%2F%2e%2e%2F&d=mobile path
        t=view&p=%%2F2Fblog%2F&d=mobile path
        t=view&p=%2Fblog%2Fa%20b%2F&d=mobile path
        t=view&p=/blog/a@b/&d=mobile path
      `)
    )("Then %s is turned away as %s", (query, reason) => {
      const result = validateQuery(query === "_" ? "" : query)
      expect(result).toEqual({ ok: false, reason })
      expect(JSON.stringify(result)).not.toContain("evil")
    })

    it("Then the size cap is exact, for a raw query and for pairs alike", () => {
      expect(AT_CAP).toHaveLength(MAX_QUERY_LENGTH)
      for (const check of [
        validateQuery,
        (q: string) => validatePairs(parseQuery(q)),
      ]) {
        expect(check(AT_CAP).ok).toBe(true)
        expect(check(`${AT_CAP}a`)).toEqual({ ok: false, reason: "size" })
      }
    })

    it("Then the size cap counts an escape as the three characters it is", () => {
      const base = "t=view&p=%2F&d=mobile"
      const query = `${base}&r=${"a".repeat(MAX_QUERY_LENGTH - base.length - 3)}`
      expect(query).toHaveLength(MAX_QUERY_LENGTH)
      expect(validateQuery(query).ok).toBe(true)
      expect(validateQuery(`${query}a`)).toEqual({ ok: false, reason: "size" })
    })

    it("Then the same rules apply to the pairs the edge function reads", () => {
      const pairs = [
        ["t", "view"],
        ["p", "/"],
        ["d", "mobile"],
      ]
      expect(validatePairs(pairs).ok).toBe(true)
      expect(validatePairs([...pairs, ["t", "view"]])).toEqual({
        ok: false,
        reason: "key",
      })
    })
  })

  describe("Given a raw query string", () => {
    it("Then it is split into pairs without decoding anything", () => {
      expect(parseQuery("a=1&b=%2F&c")).toEqual([
        ["a", "1"],
        ["b", "%2F"],
        ["c", ""],
      ])
      expect(parseQuery("")).toEqual([])
      expect(parseQuery("a=b=c")).toEqual([["a", "b=c"]])
      expect(parseQuery("=1")).toEqual([["", "1"]])
    })
  })

  describe("Given a page path", () => {
    it.each([
      ...FIXED_PATHS,
      "/blog/a-post-1/",
      "/blog/category/ai-and-me/",
      "/projects/aptitude-training/",
      `/blog/${"a".repeat(80)}/`,
    ])("Then %s is a page path", path => {
      expect(isPagePath(path)).toBe(true)
    })

    it.each([
      ...[
        "",
        "/index.html",
        "blog/x/",
        "/blog/-x/",
        "/blog/x-/",
        "/blog/x--y/",
      ],
      ...[
        "/blog/x/y/",
        "/blog/category/a/b/",
        "/projects/a/b/",
        "/e",
        "/blog/x/ ",
      ],
      ...[
        "/foo/blog/a/",
        "/foo/projects/a/",
        "x/blog/a/",
        `/blog/${"a".repeat(81)}/`,
      ],
    ])("Then %j is not", path => {
      expect(isPagePath(path)).toBe(false)
    })

    it("Then the fixed pages are the site's own", () => {
      expect([...FIXED_PATHS].sort()).toEqual([
        "/",
        "/blog/",
        "/initiative-playbook/",
        "/job-tracker/",
        "/privacy/",
        "/projects/",
        "/services/",
      ])
    })
  })

  describe("Given a referrer's host name", () => {
    it.each(
      rows(`
        www.google.com google
        google.co.uk google
        google.de google
        google.com.au google
        google.com.br google
        gist.github.com github
        news.ycombinator.com hackernews
        search.yahoo.com yahoo
        old.reddit.com reddit
        _ direct
        acme-corp.greenhouse.io other
        ycombinator.com other
        blog.news.ycombinator.com other
        news.ycombinator.com.evil.io other
        box.com other
        github.io other
        Google.com other
        <x>.google.com other
        a<b>.google.com other
        google.c other
        google.abc other
        google.com.a other
        google.com.abc other
        google.co.u other
        google.evil.io other
        google.com.evil.io other
        [[Note]] other
        %3Cimg%3E other
      `)
    )("Then %s counts as %s", (host, name) => {
      expect(referrerName(host === "_" ? "" : host)).toBe(name)
    })

    it("Then a host of 100 characters is judged, and one of 101 is other", () => {
      expect(referrerName("a".repeat(89) + ".github.com")).toBe("github")
      expect(referrerName("a".repeat(90) + ".github.com")).toBe("other")
    })

    // Every listed site: its bare form and a sub-domain count, and a longer address does not.
    it.each(
      rows(`
        bing bing.com
        duckduckgo duckduckgo.com
        ecosia ecosia.org
        yahoo yahoo.com
        linkedin linkedin.com
        linkedin lnkd.in
        github github.com
        x x.com
        x twitter.com
        x t.co
        facebook facebook.com
        facebook fb.com
        facebook fb.me
        reddit reddit.com
        youtube youtube.com
        youtube youtu.be
        bluesky bsky.app
      `)
    )(
      "Then %s: %s is it, so is its sub-domain, and a longer address is not",
      (name, host) => {
        expect(referrerName(host)).toBe(name)
        expect(referrerName(`www.${host}`)).toBe(name)
        expect(referrerName(`${host}.evil.io`)).toBe("other")
        expect(referrerName(`evil${host}`)).toBe("other")
      }
    )

    it("Then an unusual referrer in a request is counted as other, not rejected", () => {
      expect(validateQuery(`${BASE}&r=acme-corp.greenhouse.io`)).toMatchObject({
        ok: true,
        message: { referrer: "other" },
      })
    })
  })

  describe("Given a path sent with a raw slash and with %2F (a seeded fuzz)", () => {
    // mulberry32, a small seeded generator: the same inputs every run, so a failure can be repeated.
    const seeded = (seed: number) => () => {
      seed = (seed + 0x6d2b79f5) | 0
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    const PIECES = [
      ...["/", "/", "/blog/", "/blog/category/", "/projects/", "blog", "a"],
      ...["b-c", "9", "-", "--", "A", ".", "%", "%2F", "%2f", "%252F", "?"],
      ...["&", "=", "@", " ", "é", "..", "x".repeat(40)],
    ]
    const RUNS = 20000
    const inputs = () => {
      const next = seeded(20261123)
      return Array.from({ length: RUNS }, () => {
        const count = 1 + Math.floor(next() * 7)
        let path = ""
        for (let i = 0; i < count; i++)
          path += PIECES[Math.floor(next() * PIECES.length)]
        // Short enough that the escape's two extra characters per slash never decide the size cap.
        return path.slice(0, 150)
      })
    }
    const query = (path: string) => `t=view&p=${path}&d=mobile`
    const escape = (path: string) => path.replace(/\//g, "%2F")

    it("Then each path gets the same answer either way, and enough of them are accepted to mean something", () => {
      let accepted = 0
      for (const path of inputs()) {
        const raw = validateQuery(query(path))
        expect(validateQuery(query(escape(path))), path).toEqual(raw)
        if (raw.ok) accepted++
      }
      expect(accepted).toBeGreaterThan(500)
    })

    it("Then the same fuzz would notice a validator that decoded only the first %2F (control)", () => {
      let differences = 0
      for (const path of inputs()) {
        const raw = validateQuery(query(path))
        // What such a validator would judge: the first escape undone, the others left as they came.
        const firstOnly = isPagePath(escape(path).replace("%2F", "/"))
        if (firstOnly !== raw.ok) differences++
      }
      expect(differences).toBeGreaterThan(100)
    })
  })

  describe("Given the script's own builder (the one card D will call)", () => {
    it("Then every query it builds is accepted by the validator", () => {
      for (const event of EVENTS)
        for (const device of DEVICES)
          for (const referrer of ["", "www.google.com", "odd host!"])
            for (const path of [
              "/",
              "/blog/my-post/",
              "/blog/category/ai-and-me/",
            ]) {
              const query = buildCounterQuery({ event, path, referrer, device })
              expect(validateQuery(query)).toMatchObject({
                ok: true,
                message: {
                  event,
                  path,
                  device,
                  referrer: referrerName(referrer),
                },
              })
            }
    })

    it("Then each slash goes as %2F, and a normal page needs no other escape", () => {
      const message = {
        event: "view",
        path: "/blog/my-post/",
        referrer: "",
        device: "mobile",
      }
      expect(buildCounterQuery(message)).toBe(
        "t=view&p=%2Fblog%2Fmy-post%2F&d=mobile"
      )
    })

    it("Then an unusual path is escaped further, so the validator refuses it", () => {
      const path = "/blog/café/?x=1&t=check"
      const query = buildCounterQuery({
        event: "view",
        path,
        referrer: "",
        device: "mobile",
      })
      expect(query).toContain("%C3%A9")
      expect(validateQuery(query)).toEqual({ ok: false, reason: "path" })
    })

    it("Then the address is the counter path plus the query", () => {
      const message = {
        event: "view",
        path: "/",
        referrer: "x.com",
        device: "tablet",
      }
      expect(COUNTER_PATH).toBe("/e")
      expect(counterUrl(message)).toBe("/e?t=view&p=%2F&r=x.com&d=tablet")
    })
  })
})
