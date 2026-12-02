import { describe, it, expect } from "vitest"
import { Buffer } from "node:buffer"
import { readFileSync } from "node:fs"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { runInNewContext } from "node:vm"
import { join } from "node:path"
import { build, edgeSource } from "../../infra/counter/build.mjs"
import {
  edgeAccepts,
  edgeEvent,
  inBundle,
  loadEdge,
} from "./support/counterEdge"

const GOOD = "t=view&p=/blog/my-post/&r=www.linkedin.com&d=mobile"
const edge = loadEdge()

// Stryker's copy of the source is full of its own switching code, which is not what CloudFront will run, so the two
// tests of the real source's size and syntax are for the normal run only (CI runs it before the mutation job).
const underStryker = "__stryker__" in globalThis

describe("Counter edge function (unit)", () => {
  describe("Given a GET with the expected parameters", () => {
    it("Then it passes through untouched, to the counter", () => {
      const event = edgeEvent("GET", GOOD)
      expect(edge(event)).toEqual({ method: "GET", uri: "/e" })
      expect(edgeAccepts(edge, "GET", GOOD)).toBe(true)
    })

    it("Then it reads the query exactly as CloudFront's rawQueryString() gives it", () => {
      const seen: string[] = []
      const event = edgeEvent("GET", GOOD)
      event.request.rawQueryString = () => {
        seen.push("read")
        return GOOD
      }
      expect(edge(event).statusCode).toBeUndefined()
      expect(seen).toEqual(["read"])
    })
  })

  describe("Given a request that breaks a rule (test 5)", () => {
    it.each(["POST", "HEAD", "OPTIONS", "PUT", "DELETE", "PATCH", "get", ""])(
      "Then the method %j is answered with 400, whatever the query",
      method => {
        expect(edge(edgeEvent(method, GOOD))).toEqual({
          statusCode: 400,
          statusDescription: "Bad Request",
        })
      }
    )

    it.each([
      ["an unknown key", `${GOOD}&x=1`],
      ["a repeated key", `${GOOD}&d=tablet`],
      ["a missing path", "t=view&d=mobile"],
      ["an unknown event", "t=evil&p=/&d=mobile"],
      ["an unknown device", "t=view&p=/&d=watch"],
      ["a path that is not a page", "t=view&p=/not-a-page&d=mobile"],
      ["a path with a query", "t=view&p=/blog/x?y=1&d=mobile"],
      ["an empty query", ""],
    ])("Then %s is answered with 400", (_name, query) => {
      expect(edge(edgeEvent("GET", query)).statusCode).toBe(400)
    })

    it.each(["/", "/e/", "/E", "/e ", "/x", "/e/../", "/e%2F", ""])(
      "Then the address %j is answered with 400, whatever the query",
      uri => {
        expect(edgeAccepts(edge, "GET", GOOD, uri)).toBe(false)
      }
    )

    it("Then an address with no query string at all, or a bare ?, is answered with 400, not an error", () => {
      expect(edge(edgeEvent("GET", undefined)).statusCode).toBe(400)
      expect(edge(edgeEvent("GET", "")).statusCode).toBe(400)
    })

    it("Then a query over the size cap is answered with 400", () => {
      expect(edgeAccepts(edge, "GET", `${GOOD}&r=${"a".repeat(512)}`)).toBe(
        false
      )
    })

    it("Then the same request passes once the fault is removed (positive control)", () => {
      expect(edgeAccepts(edge, "GET", GOOD)).toBe(true)
    })
  })

  describe("Given the function's source", () => {
    const source = edgeSource()

    it.skipIf(underStryker)(
      "Then it fits CloudFront Functions' size limit of 10 KB",
      () => {
        // AWS quotas, "Quotas on CloudFront Functions": "Maximum function size", 10 KB, not adjustable.
        // https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cloudfront-limits.html, read 21 Nov 2026
        expect(Buffer.byteLength(source)).toBeLessThan(10 * 1024)
      }
    )

    it("Then it never logs, because a function's logs are billed outside the Free plan", () => {
      expect(source).not.toMatch(/\bconsole\b/)
    })

    it("Then it is one plain script: no import, export or require", () => {
      expect(source).not.toMatch(/^\s*(import|export)\b/m)
      expect(source).not.toMatch(/\brequire\s*\(/)
    })

    it.skipIf(underStryker)(
      "Then it uses only syntax and objects that cloudfront-js-2.0 documents",
      () => {
        // Supported: ES 5.1 and some of ES 6 to 12. Not listed on
        // https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/functions-javascript-runtime-20.html
        // (read 21 and 23 Nov 2026): Map, Set, URLSearchParams, optional chaining, null coalescing, spread, classes,
        // Array.from, flatMap and Object.fromEntries. The sandbox is Node's, which has them, so they are banned here.
        for (const unlisted of [
          /\?\./,
          /\?\?/,
          /\.\.\./,
          /\bclass\b/,
          /\bnew\s+(Map|Set|WeakMap|URL|URLSearchParams)\b/,
          /\bURLSearchParams\b/,
          /\bawait\b/,
          /\(\?<[=!]/,
          /\bBigInt\b/,
          /\bArray\.from\b/,
          /\.flatMap\(/,
          /\bObject\.fromEntries\b/,
        ])
          expect(source).not.toMatch(unlisted)
      }
    )

    it("Then the shared definition still returns its own verdict, not the handler's", () => {
      // The bundle once held two top-level functions called reject, so validatePairs answered with the 400 response.
      expect(inBundle('validatePairs([["x", "1"]])')).toEqual({
        ok: false,
        reason: "key",
      })
      expect(inBundle("validateQuery('t=view&p=%2F&d=mobile').ok")).toBe(true)
    })

    it.skipIf(underStryker)(
      "Then no name is declared twice at the top level",
      () => {
        const names = (text: string) =>
          [...text.matchAll(/^(?:function|const|let|var)\s+([\w$]+)/gm)].map(
            m => m[1]
          )
        const repeated = (list: string[]) =>
          list.filter((name, at) => list.indexOf(name) !== at)
        // A bundle with the fault, so the check is shown to catch it.
        expect(
          repeated(names(edgeSource("function a() {}", "function a() {}")))
        ).toEqual(["a"])
        expect(names(source).length).toBeGreaterThan(5)
        expect(repeated(names(source))).toEqual([])
      }
    )

    it("Then the sandbox runs it in strict mode, as the runtime does (a sloppy one is told apart)", () => {
      const probe =
        "(function () { try { handler.caller; return 'sloppy' } catch (e) { return 'strict' } })()"
      expect(inBundle(probe)).toBe("strict")
      expect(runInNewContext(`function handler() {}\n${probe}`)).toBe("sloppy")
    })

    it("Then it carries the shared message definition word for word", () => {
      const shared = readFileSync("src/lib/counterMessage.mjs", "utf8")
      expect(source).toContain(shared.replace(/^export /gm, "").trim())
    })

    it("Then it is the same each time it is built", () => {
      expect(edgeSource()).toBe(source)
    })
  })

  describe("Given the build script", () => {
    it("Then it joins the two files with one blank line and ends with one newline", () => {
      expect(
        edgeSource("export const a = 1\n\n", "\n\nfunction handler() {}\n\n")
      ).toBe("const a = 1\n\nfunction handler() {}\n")
    })

    it("Then it takes the export keyword off only where a line starts with it", () => {
      expect(
        edgeSource(
          "export const a = 1 // export of b\nexport function f() {}\nconst c = 'export d'",
          "function handler() {}"
        )
      ).toBe(
        "const a = 1 // export of b\nfunction f() {}\nconst c = 'export d'\n\nfunction handler() {}\n"
      )
    })

    it("Then it writes the edge function's code to edge.js in the folder it is given", () => {
      const out = mkdtempSync(join(tmpdir(), "counter-build-"))
      try {
        build(join(out, "nested", "deeper"))
        expect(
          readFileSync(join(out, "nested", "deeper", "edge.js"), "utf8")
        ).toBe(edgeSource())
      } finally {
        rmSync(out, { recursive: true, force: true })
      }
    })
  })
})
