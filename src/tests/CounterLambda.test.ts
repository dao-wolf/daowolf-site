import { describe, it, expect, vi, afterEach } from "vitest"
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { inspect } from "node:util"
import { pathToFileURL } from "node:url"
import { build, lambdaFiles, sitemapPaths } from "../../infra/counter/build.mjs"
import { createCounter } from "../../infra/counter/lambda/counter.mjs"
import { DEVICES, validateQuery } from "../lib/counterMessage.mjs"
import { BAD_QUERIES, GOOD_PATHS, goodQueries } from "./support/counterCases"
import { edgeAccepts, loadEdge } from "./support/counterEdge"

// Design tests 4 (no visitor address is ever written or logged), 5 (bad requests are rejected) and 8 (the Lambda's
// side of the contract). The addresses are from the documentation range 203.0.113.0/24, so none is anyone's.

const FORWARDED_FOR = "203.0.113.77"
const SOURCE_IP = "203.0.113.23"
const GOOD = "t=view&p=/blog/my-post/&r=www.linkedin.com&d=mobile"
const TABLE = "the-table"
// The pages the build lists, for the tests: a page on the list is counted under its own name.
const PAGES = new Set(["/", "/blog/", "/blog/my-post/", ...GOOD_PATHS])

/** A function URL event as AWS sends it, carrying everything the Lambda must never use. */
const lambdaEvent = (rawQueryString: string, method = "GET") => ({
  version: "2.0",
  rawPath: "/e",
  rawQueryString,
  cookies: ["_ga=GA1.1.probe"],
  headers: {
    "x-forwarded-for": FORWARDED_FOR,
    "user-agent": "Amazon CloudFront",
    referer: "https://probe.invalid/?email=a@b.test",
    cookie: "_ga=GA1.1.probe",
  },
  requestContext: {
    accountId: "anonymous",
    http: { method, path: "/e", sourceIp: SOURCE_IP, userAgent: "probe" },
  },
  isBase64Encoded: false,
})

// What the Lambda may read of an event: the method, and the query string.
const ALLOWED_READS = [
  "requestContext",
  "requestContext.http",
  "requestContext.http.method",
  "rawQueryString",
]

/**
 * An event that records every read and throws on any but the allowed ones. It records before it throws, so a read the
 * Lambda hides in a try block still shows in `reads`. Listing a property (keys, `in`, JSON) counts as reading it all.
 */
function strictEvent(rawQueryString: string, method = "GET") {
  const reads: string[] = []
  const refuse = (what: string): never => {
    reads.push(what)
    throw new Error(`the Lambda read ${what}`)
  }
  const guard = <T extends object>(target: T, path: string): T =>
    new Proxy(target, {
      get(object, key) {
        const name = path === "" ? String(key) : `${path}.${String(key)}`
        if (!ALLOWED_READS.includes(name)) return refuse(name)
        reads.push(name)
        const value = (object as Record<string, unknown>)[key as string]
        return typeof value === "object" && value !== null
          ? guard(value, name)
          : value
      },
      has: (_object, key) => refuse(`has ${path}.${String(key)}`),
      ownKeys: () => refuse(`keys of ${path || "the event"}`),
      getOwnPropertyDescriptor: (_object, key) =>
        refuse(`descriptor ${path}.${String(key)}`),
    })
  return { event: guard(lambdaEvent(rawQueryString, method), ""), reads }
}

type Update = { Key: { pk: { S: string }; sk: { S: string } } } & Record<
  string,
  unknown
>

function setup(options: { failOn?: string } = {}) {
  const updates: Update[] = []
  const errors: string[] = []
  const handler = createCounter({
    tableName: TABLE,
    pages: PAGES,
    now: () => new Date("2026-11-21T23:59:59.999Z"),
    update: async (input: Update) => {
      updates.push(input)
      if (input.Key.sk.S === options.failOn) throw new Error("throttled")
    },
    onError: code => errors.push(code),
  })
  return { handler, updates, errors }
}
const sortKeys = (updates: Update[]) => updates.map(u => u.Key.sk.S).sort()

afterEach(() => vi.restoreAllMocks())

/** Everything the handler wrote, logged, returned or threw, for one event, as one string. */
async function everything(
  handler: (e: unknown) => Promise<unknown>,
  event: unknown,
  updates: Update[] = []
) {
  const logged: unknown[] = []
  for (const level of ["log", "info", "warn", "error", "debug"] as const)
    vi.spyOn(console, level).mockImplementation(
      (...args) => void logged.push(args)
    )
  // Anything written straight to the process's output counts as logged too.
  for (const stream of [process.stdout, process.stderr])
    vi.spyOn(stream, "write").mockImplementation(((...args: unknown[]) => {
      logged.push(args)
      return true
    }) as never)
  let outcome: unknown
  try {
    outcome = await handler(event)
  } catch (error) {
    outcome = String(error)
  }
  return JSON.stringify({ logged, updates, outcome })
}

describe("Counter Lambda (unit)", () => {
  describe("Given a valid page view", () => {
    it("Then it adds 1 to four daily totals and answers 204 with no body and no caching", async () => {
      const { handler, updates } = setup()
      const response = await handler(lambdaEvent(GOOD))
      expect(response).toEqual({
        statusCode: 204,
        headers: { "cache-control": "no-store" },
        body: "",
      })
      expect(sortKeys(updates)).toEqual([
        "device#mobile",
        "page#/blog/my-post/",
        "src#linkedin",
        "total#views",
      ])
      for (const update of updates)
        expect(update).toMatchObject({
          TableName: TABLE,
          Key: { pk: { S: "2026-11-21" } },
          UpdateExpression: "ADD n :one",
          ExpressionAttributeValues: { ":one": { N: "1" } },
          ReturnValues: "NONE",
        })
    })

    it("Then an item holds a day, a name and a count, and nothing else (the day is in UTC)", async () => {
      const { handler, updates } = setup()
      await handler(lambdaEvent(GOOD))
      for (const update of updates) {
        expect(Object.keys(update.Key).sort()).toEqual(["pk", "sk"])
        expect(update.UpdateExpression).toBe("ADD n :one")
      }
    })

    it("Then a view with no referrer counts as direct", async () => {
      const { handler, updates } = setup()
      await handler(lambdaEvent("t=view&p=/&d=desktop"))
      expect(sortKeys(updates)).toEqual([
        "device#desktop",
        "page#/",
        "src#direct",
        "total#views",
      ])
    })

    it("Then an unusual referrer is counted as other and never becomes a name of its own", async () => {
      const { handler, updates } = setup()
      for (const r of ["<img src=x>", "[[Note]]", "acme-corp.greenhouse.io"])
        await handler(lambdaEvent(`t=view&p=/&d=mobile&r=${r}`))
      const sources = updates
        .map(u => u.Key.sk.S)
        .filter(sk => sk.startsWith("src#"))
      expect(new Set(sources)).toEqual(new Set(["src#other"]))
      expect(sources).toHaveLength(3)
    })
  })

  describe("Given a tagged check hit", () => {
    it("Then it adds 1 to the check total only, and never to a view, page, source or device", async () => {
      const { handler, updates } = setup()
      expect(
        (await handler(lambdaEvent("t=check&p=/&d=mobile&r=github.com")))
          .statusCode
      ).toBe(204)
      expect(sortKeys(updates)).toEqual(["check#hits"])
    })
  })

  describe("Given a request that breaks a rule (test 5)", () => {
    it.each(BAD_QUERIES)("Then %j gets 400 and writes nothing", async query => {
      const { handler, updates, errors } = setup()
      expect((await handler(lambdaEvent(query))).statusCode).toBe(400)
      expect(updates).toEqual([])
      expect(errors).toEqual([])
    })

    it.each(["POST", "PUT", "DELETE", "HEAD", "OPTIONS", "get", ""])(
      "Then the method %j gets 405 and writes nothing",
      async method => {
        const { handler, updates } = setup()
        expect((await handler(lambdaEvent(GOOD, method))).statusCode).toBe(405)
        expect(updates).toEqual([])
      }
    )

    it("Then one leading ? on the query string is ignored, and a second is not", async () => {
      const { handler, updates } = setup()
      expect((await handler(lambdaEvent(`?${GOOD}`))).statusCode).toBe(204)
      expect(updates).toHaveLength(4)
      for (const query of [`??${GOOD}`, "?", ""])
        expect((await handler(lambdaEvent(query))).statusCode, query).toBe(400)
      expect(updates).toHaveLength(4)
    })

    it("Then an event with no query string gets 400", async () => {
      const { handler, updates } = setup()
      expect(
        (await handler({ requestContext: { http: { method: "GET" } } }))
          .statusCode
      ).toBe(400)
      expect(updates).toEqual([])
    })

    it("Then the same request that passed counts once the fault is removed (positive control)", async () => {
      const { handler, updates } = setup()
      expect((await handler(lambdaEvent(GOOD))).statusCode).toBe(204)
      expect(updates).toHaveLength(4)
    })

    it("Then rejected requests are counted by AWS, not logged: 100 of them print nothing", async () => {
      const { handler } = setup()
      const out = await everything(async event => {
        for (let i = 0; i < 100; i++) await handler(event)
      }, lambdaEvent("t=evil&p=/&d=mobile"))
      expect(JSON.parse(out).logged).toEqual([])
    })
  })

  describe("Given a visitor's address in the event (test 4)", () => {
    const leaks = async (
      handler: (e: unknown) => Promise<unknown>,
      event: unknown,
      updates: Update[] = []
    ) => {
      const text = await everything(handler, event, updates)
      return text.includes(FORWARDED_FOR) || text.includes(SOURCE_IP)
    }

    const METHOD_READS = ALLOWED_READS.slice(0, 3)

    it("Then it reads only the method and the query string, in that order, and does what it should with them", async () => {
      const cases: [string, string, string, number, number, string[]][] = [
        ["a view", GOOD, "GET", 204, 4, ALLOWED_READS],
        ["a check hit", "t=check&p=/&d=mobile", "GET", 204, 1, ALLOWED_READS],
        ["a bad query", "t=evil&p=/&d=mobile", "GET", 400, 0, ALLOWED_READS],
        ["a bad method", GOOD, "POST", 405, 0, METHOD_READS],
      ]
      for (const [name, query, method, status, writes, reads] of cases) {
        const { handler, updates } = setup()
        const { event, reads: seen } = strictEvent(query, method)
        expect((await handler(event)).statusCode, name).toBe(status)
        expect(updates, name).toHaveLength(writes)
        expect(seen, name).toEqual(reads)
      }
      // The path where a write fails reads nothing more.
      const failing = setup({ failOn: "total#views" })
      const { event, reads: seen } = strictEvent(GOOD)
      expect((await failing.handler(event)).statusCode).toBe(503)
      expect(failing.updates).toHaveLength(4)
      expect(seen).toEqual(ALLOWED_READS)
    })

    it("Then the recorder would notice a read of the headers, the keys or the whole event, even one hidden in a try block (positive control)", async () => {
      const { event, reads } = strictEvent(GOOD)
      const peeks = [
        () => event.headers,
        () => Object.keys(event),
        () => "cookies" in event,
        () => JSON.stringify(event),
      ]
      for (const peek of peeks)
        try {
          peek()
        } catch {
          // hidden, as a careless handler might
        }
      expect(reads).toEqual([
        "headers",
        "keys of the event",
        "has .cookies",
        "toJSON",
      ])
    })

    it("Then no address is written, logged, returned or thrown, on the success path and every error path", async () => {
      const cases: [string, string, string, number, number][] = [
        ["a view", GOOD, "GET", 204, 4],
        ["a check hit", "t=check&p=/&d=mobile", "GET", 204, 1],
        ["a bad query", "t=evil&p=/&d=mobile", "GET", 400, 0],
        [
          "a query that holds an address",
          `t=view&p=/ip-${FORWARDED_FOR}/&d=mobile`,
          "GET",
          400,
          0,
        ],
        ["a bad method", GOOD, "POST", 405, 0],
        ["a failed write", GOOD, "GET", 503, 4],
      ]
      for (const [name, query, method, status, writes] of cases) {
        const { handler, updates } = setup({
          failOn: name === "a failed write" ? "total#views" : undefined,
        })
        const text = await everything(
          handler,
          lambdaEvent(query, method),
          updates
        )
        expect(JSON.parse(text).outcome.statusCode, name).toBe(status)
        expect(updates, name).toHaveLength(writes)
        // Nothing at all is printed, so a hash or a dump of the event would show too, not only the address itself.
        expect(JSON.parse(text).logged, name).toEqual([])
        expect(
          text.includes(FORWARDED_FOR) || text.includes(SOURCE_IP),
          name
        ).toBe(false)
      }
    })

    it("Then the checks above would notice a build that logs the event (positive control)", async () => {
      const { handler, updates } = setup()
      const leaky = async (event: unknown) => {
        console.log(event)
        return handler(event)
      }
      expect(await leaks(leaky, lambdaEvent(GOOD), updates)).toBe(true)
    })

    it("Then the checks would notice a hash of the address, or a dump of the event, in the log (positive control)", async () => {
      const { handler, updates } = setup()
      const prints = [
        () =>
          console.log(createHash("sha256").update(FORWARDED_FOR).digest("hex")),
        (event: unknown) => console.log(inspect(event, { depth: 4 })),
      ]
      for (const print of prints) {
        const leaky = async (event: unknown) => {
          print(event)
          return handler(event)
        }
        const text = await everything(leaky, lambdaEvent(GOOD), updates)
        expect(JSON.parse(text).logged).not.toEqual([])
      }
    })

    it("Then the checks would notice an address printed straight to the output (positive control)", async () => {
      const { handler, updates } = setup()
      for (const stream of ["stdout", "stderr"] as const) {
        const leaky = async (event: unknown) => {
          process[stream].write(JSON.stringify(event))
          return handler(event)
        }
        expect(await leaks(leaky, lambdaEvent(GOOD), updates), stream).toBe(
          true
        )
      }
    })

    it("Then the checks would notice an address written to the table (positive control)", async () => {
      const updates: Update[] = []
      const handler = createCounter({
        tableName: TABLE,
        pages: PAGES,
        now: () => new Date(),
        update: async (input: Update) =>
          void updates.push({ ...input, who: FORWARDED_FOR }),
      })
      expect(await leaks(handler, lambdaEvent(GOOD), updates)).toBe(true)
    })
  })

  describe("Given a page that is not on the site's list (the table's names stay fixed)", () => {
    it("Then a made-up slug counts as page#other, and its text never reaches the table", async () => {
      const { handler, updates } = setup()
      const query = "t=view&p=/projects/jane-smith-acme-corp/&d=mobile"
      expect((await handler(lambdaEvent(query))).statusCode).toBe(204)
      expect(sortKeys(updates)).toEqual([
        "device#mobile",
        "page#other",
        "src#direct",
        "total#views",
      ])
      expect(JSON.stringify(updates)).not.toContain("jane")
    })

    it("Then a page on the list keeps its own name, however its slashes were sent", async () => {
      for (const p of ["/blog/my-post/", "%2Fblog%2Fmy-post%2F"]) {
        const { handler, updates } = setup()
        await handler(lambdaEvent(`t=view&p=${p}&d=mobile`))
        expect(sortKeys(updates)).toContain("page#/blog/my-post/")
      }
    })

    it("Then whatever is sent, every name in the table is from a fixed set", async () => {
      const made = ["a-1", "x", "jane-smith-acme-corp", "a".repeat(80)]
      const queries = [
        ...goodQueries(),
        ...made.flatMap(slug =>
          ["blog", "blog/category", "projects"].map(
            where => `t=view&p=/${where}/${slug}/&r=made-up.example&d=tablet`
          )
        ),
      ]
      const names = new Set<string>()
      for (const query of queries) {
        const { handler, updates } = setup()
        await handler(lambdaEvent(query))
        for (const name of sortKeys(updates)) names.add(name)
      }
      const fixed = new Set([
        "total#views",
        "check#hits",
        "page#other",
        ...[...PAGES].map(path => `page#${path}`),
        ...DEVICES.map(device => `device#${device}`),
        ...[
          "direct",
          "other",
          "google",
          "bing",
          "duckduckgo",
          "ecosia",
          "yahoo",
          "linkedin",
          "github",
          "x",
          "facebook",
          "reddit",
          "hackernews",
          "youtube",
          "bluesky",
        ].map(source => `src#${source}`),
      ])
      expect([...names].filter(name => !fixed.has(name))).toEqual([])
      expect(names.has("page#other")).toBe(true)
    })
  })

  describe("Given the table refuses a write", () => {
    it("Then it still tries all four, reports one fixed code, answers 503 and echoes nothing", async () => {
      const { handler, updates, errors } = setup({
        failOn: "page#/blog/my-post/",
      })
      const response = await handler(lambdaEvent(GOOD))
      expect(response.statusCode).toBe(503)
      expect(updates).toHaveLength(4)
      expect(errors).toEqual(["WRITE_FAILED"])
    })
  })

  describe("Given the day changes", () => {
    it("Then a hit just after midnight UTC counts for the new day", async () => {
      const updates: Update[] = []
      const handler = createCounter({
        tableName: TABLE,
        pages: PAGES,
        now: () => new Date("2026-11-22T00:00:00.000Z"),
        update: async (i: Update) => void updates.push(i),
      })
      await handler(lambdaEvent(GOOD))
      expect(new Set(updates.map(u => u.Key.pk.S))).toEqual(
        new Set(["2026-11-22"])
      )
    })
  })

  describe("Given the shared message definition (test 8, the Lambda's side)", () => {
    const edge = loadEdge()

    it.each(goodQueries())(
      "Then the Lambda and the edge function both accept %s",
      async query => {
        const { handler } = setup()
        expect((await handler(lambdaEvent(query))).statusCode).toBe(204)
        expect(edgeAccepts(edge, "GET", query)).toBe(true)
      }
    )

    it.each(BAD_QUERIES)(
      "Then the Lambda and the edge function both reject %j",
      async query => {
        const { handler } = setup()
        expect((await handler(lambdaEvent(query))).statusCode).toBe(400)
        expect(edgeAccepts(edge, "GET", query)).toBe(false)
        expect(validateQuery(query).ok).toBe(false)
      }
    )

    it("Then the Lambda imports the shared file and holds no copy of its rules", () => {
      const source = readFileSync("infra/counter/lambda/counter.mjs", "utf8")
      expect(source).toContain('from "../../../src/lib/counterMessage.mjs"')
      expect(source).not.toMatch(/\bPARAMS\b|\bDEVICES\b|\bEVENTS\b|isPagePath/)
    })
  })

  describe("Given the build for deploy", () => {
    const withTempDir = async (run: (dir: string) => unknown) => {
      const dir = mkdtempSync(join(tmpdir(), "counter-lambda-"))
      try {
        await run(dir)
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    }

    it("Then the Lambdas sit beside a copy of the shared file and the list of pages, import it from their own folder, and run from there", async () => {
      await withTempDir(async out => {
        build(out, ["/", "/blog/my-post/"])
        const dir = join(out, "lambda")
        expect(readdirSync(dir).sort()).toEqual(
          [
            ...readdirSync("infra/counter/lambda"),
            "counterMessage.mjs",
            "pages.json",
          ].sort()
        )
        expect(readFileSync(join(dir, "pages.json"), "utf8")).toBe(
          '["/","/blog/my-post/"]\n'
        )
        for (const name of readdirSync(dir).filter(n => n.endsWith(".mjs")))
          expect(readFileSync(join(dir, name), "utf8")).not.toContain("../")
        const built = await import(pathToFileURL(join(dir, "counter.mjs")).href)
        const updates: Update[] = []
        const handler = built.createCounter({
          tableName: TABLE,
          pages: PAGES,
          now: () => new Date(),
          update: async (i: Update) => void updates.push(i),
        })
        expect((await handler(lambdaEvent(GOOD))).statusCode).toBe(204)
        expect(updates).toHaveLength(4)
      })
    })

    it("Then a file left in the Lambdas' folder by an older build is cleared, and nothing else is touched", async () => {
      await withTempDir(out => {
        mkdirSync(join(out, "lambda"))
        writeFileSync(join(out, "lambda", "stale.mjs"), "old")
        writeFileSync(join(out, "notes.txt"), "mine")
        build(out, ["/"])
        expect(existsSync(join(out, "lambda", "stale.mjs"))).toBe(false)
        expect(readFileSync(join(out, "notes.txt"), "utf8")).toBe("mine")
      })
    })

    it("Then only the .mjs files are zipped, not an editor's leftovers", () => {
      expect(
        Object.keys(
          lambdaFiles([
            "counter.mjs",
            ".DS_Store",
            "counter.mjs.orig",
            "x.json",
          ])
        ).sort()
      ).toEqual(["counter.mjs", "counterMessage.mjs"])
    })

    it("Then the copy of the shared file is the file itself, word for word", () => {
      expect(lambdaFiles([])["counterMessage.mjs"]).toBe(
        readFileSync("src/lib/counterMessage.mjs", "utf8")
      )
    })

    it("Then a folder whose lambda/ is the Lambdas' own source is refused, and the sources stay", async () => {
      // A link to the real folder stands in for the command-line case `build.mjs infra/counter`, which would
      // clear the sources: the check is on where the folder really is, and a link cannot delete them if it fails.
      await withTempDir(out => {
        symlinkSync(resolve("infra/counter/lambda"), join(out, "lambda"))
        expect(() => build(out, ["/"])).toThrow("Lambdas' own source folder")
        expect(readdirSync("infra/counter/lambda")).toContain("counter.mjs")
        expect(existsSync(join(out, "edge.js"))).toBe(false)
      })
    })

    // On a volume that ignores case (macOS by default), another spelling of the source folder is the same folder. A
    // link to that spelling stands in for it, so a failing guard clears only the link. On Linux the test is skipped.
    const respelled = resolve("INFRA/Counter/lambda")
    it.skipIf(!existsSync(respelled))(
      "Then the same folder reached by another spelling of its path is refused too",
      async () => {
        await withTempDir(out => {
          symlinkSync(respelled, join(out, "lambda"))
          expect(() => build(out, ["/"])).toThrow("Lambdas' own source folder")
          expect(readdirSync("infra/counter/lambda")).toContain("counter.mjs")
        })
      }
    )

    it("Then a page the validator would turn away stops the build before anything is written", async () => {
      await withTempDir(out => {
        expect(() => build(out, ["/", "/not a page"])).toThrow(
          "turn these pages away: /not a page"
        )
        expect(readdirSync(out)).toEqual([])
      })
    })

    it("Then the page list is read from the sitemap files, sorted, without repeats, ignoring the index", async () => {
      await withTempDir(dist => {
        const sitemap = (...paths: string[]) =>
          paths
            .map(p => `<url><loc>https://daowolf.com${p}</loc></url>`)
            .join("")
        writeFileSync(join(dist, "sitemap-0.xml"), sitemap("/b/", "/a/"))
        writeFileSync(join(dist, "sitemap-1.xml"), sitemap("/a/", "/c/"))
        writeFileSync(join(dist, "sitemap-10.xml"), sitemap("/ten/"))
        writeFileSync(
          join(dist, "sitemap-index.xml"),
          sitemap("/sitemap-0.xml", "/sitemap-1.xml", "/sitemap-10.xml")
        )
        // None of these is a sitemap file the site writes.
        for (const name of [
          "other.xml",
          "xsitemap-0.xml",
          "sitemap-0.xml.bak",
          "sitemap-.xml",
        ])
          writeFileSync(join(dist, name), sitemap("/not-this/"))
        expect(sitemapPaths(dist)).toEqual(["/a/", "/b/", "/c/", "/ten/"])
      })
    })

    it("Then a sitemap index that names a file the build does not read is an error, not a quiet gap", async () => {
      await withTempDir(dist => {
        const index = (...names: string[]) =>
          names
            .map(n => `<sitemap><loc>https://daowolf.com/${n}</loc></sitemap>`)
            .join("")
        writeFileSync(
          join(dist, "sitemap-0.xml"),
          "<url><loc>https://daowolf.com/a/</loc></url>"
        )
        writeFileSync(
          join(dist, "sitemap-news.xml"),
          "<loc>https://x.test/n/</loc>"
        )
        for (const named of ["sitemap-2.xml", "sitemap-news.xml"]) {
          writeFileSync(
            join(dist, "sitemap-index.xml"),
            index("sitemap-0.xml", named)
          )
          expect(() => sitemapPaths(dist), named).toThrow(
            `sitemap-index.xml names ${named}, which is not read`
          )
        }
        writeFileSync(join(dist, "sitemap-index.xml"), index("sitemap-0.xml"))
        expect(sitemapPaths(dist)).toEqual(["/a/"])
      })
    })

    it("Then a folder with no sitemap, or no folder at all, is an error, not an empty list", async () => {
      await withTempDir(dist => {
        expect(() => sitemapPaths(dist)).toThrow("build the site first")
        expect(() => sitemapPaths(join(dist, "missing"))).toThrow(
          "build the site first"
        )
      })
    })

    it("Then running the script from the command line builds into the folder it is given", async () => {
      await withTempDir(out => {
        const printed = execFileSync(
          process.execPath,
          ["infra/counter/build.mjs", out],
          { encoding: "utf8" }
        )
        const pages = sitemapPaths()
        expect(printed).toBe(
          `${pages.length} pages from the built site:\n${pages.join("\n")}\n`
        )
        expect(existsSync(join(out, "edge.js"))).toBe(true)
        expect(readFileSync(join(out, "lambda", "pages.json"), "utf8")).toBe(
          `${JSON.stringify(sitemapPaths())}\n`
        )
      })
    })

    it("Then the entry point reads the page list and makes one attempt", () => {
      const source = readFileSync(
        "infra/counter/lambda/counter-index.mjs",
        "utf8"
      )
      expect(source).toContain("new DynamoDBClient({ maxAttempts: 1 })")
      expect(source).toContain('new URL("./pages.json"')
      expect(source).toMatch(/createCounter\(\{[^}]*\bpages,/)
    })
  })
})
