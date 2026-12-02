import { describe, it, expect } from "vitest"
import { sitemapPaths } from "../../infra/counter/build.mjs"
import {
  DEVICES,
  EVENTS,
  buildCounterQuery,
  isPagePath,
  validateQuery,
} from "../lib/counterMessage.mjs"
import { edgeAccepts, loadEdge } from "./support/counterEdge"

// Test 8 of the design: the browser script, the edge function and the Lambda share one definition of the
// message. The script's builder comes from that definition, so a request built with it must pass both
// validators, and each kind of bad request must fail both. This file holds the edge side; CounterLambda.test.ts
// holds the Lambda side against the same lists (src/tests/support/counterCases.ts).

import {
  BAD_QUERIES,
  GOOD_PATHS,
  GOOD_REFERRERS,
  RAW_SLASH_QUERIES,
  goodQueries,
} from "./support/counterCases"

const edge = loadEdge()

describe("Counter message contract (test 8)", () => {
  describe("Given a request the script's own builder made", () => {
    it.each(goodQueries())(
      "Then the edge function and the validator both accept %s",
      query => {
        expect(edgeAccepts(edge, "GET", query)).toBe(true)
        expect(validateQuery(query).ok).toBe(true)
      }
    )

    it("Then there are enough of them to mean something", () => {
      expect(goodQueries().length).toBe(
        EVENTS.length *
          DEVICES.length *
          GOOD_REFERRERS.length *
          GOOD_PATHS.length +
          RAW_SLASH_QUERIES.length
      )
    })
  })

  describe("Given each kind of bad request", () => {
    it.each(BAD_QUERIES)("Then both reject %s", query => {
      expect(edgeAccepts(edge, "GET", query)).toBe(false)
      expect(validateQuery(query).ok).toBe(false)
    })
  })

  describe("Given a request only one side could judge", () => {
    it("Then the two sides never disagree on a spread of near misses", () => {
      const base = buildCounterQuery({
        event: "view",
        path: "/blog/x/",
        referrer: "github.com",
        device: "desktop",
      })
      const mutations = [
        base,
        base.replace("t=view", "t=views"),
        base.replace("t=view", "T=view"),
        base.replace("%2Fblog%2Fx%2F", "%2Fblog%2Fx"),
        base.replace("%2Fblog%2Fx%2F", "%2Fblog%2FX%2F"),
        base.replace(/%2F/g, "/"),
        base.replace("%2F", "%2f"),
        base.replace("%2F", "%252F"),
        base.replace("%2F", "%"),
        base.replace("%2F", "%2F%2F"),
        base.replace("d=desktop", "d="),
        `${base}&`,
        `&${base}`,
        `${base}&t=view`,
        base.replace("&r=github.com", ""),
        base.replace("&r=github.com", "&r="),
        base.replace(/&/g, ";"),
        base.replace("=", "=="),
      ]
      // Each change must have changed something, or it tests nothing.
      for (const query of mutations.slice(1)) expect(query).not.toBe(base)
      for (const query of mutations)
        expect(edgeAccepts(edge, "GET", query), query).toBe(
          validateQuery(query).ok
        )
    })
  })

  describe("Given the pages of the built site", () => {
    // A path shape that is too narrow would silently drop real visits. Every page the build lists must pass.
    const locs = sitemapPaths()

    it("Then the sitemap was found and lists pages (so this cannot pass by being empty)", () => {
      expect(locs.length).toBeGreaterThan(10)
    })

    it("Then every page in it is a well-formed page path", () => {
      expect(locs.filter(path => !isPagePath(path))).toEqual([])
    })

    it("Then the edge function lets each of them through", () => {
      for (const path of locs)
        expect(
          edgeAccepts(
            edge,
            "GET",
            buildCounterQuery({
              event: "view",
              path,
              referrer: "",
              device: "mobile",
            })
          ),
          path
        ).toBe(true)
    })
  })
})
