import { describe, it, expect, afterEach } from "vitest"
import * as fs from "fs"
import * as os from "os"
import * as path from "path"
import { TOOLS, toolPackage } from "../../scripts/copy-tools.mjs"
import {
  smokeTools,
  toolChecks,
  toolsInBuild,
} from "../../scripts/smoke-tools.mjs"

// The deploy's tool smoke test (scripts/smoke-tools.mjs), run offline: a fixture
// folder stands in for dist/, and a fake fetch serves it as the live site. The
// fixture's tool page has moved to /projects/demo-tool/ and left an Astro
// redirect page at /demo-tool/. The home page doesn't load the tool, and the
// tool's own frame.html is one of its files, not a page.
const FIXTURE = path.join(process.cwd(), "src/tests/fixtures/smoke-tools/site")
const SITE = "https://example.test"
const PAGE = "/projects/demo-tool/"
const OLD = "/demo-tool/"
const ELEMENT = "/tools/demo-tool/1.0.0/element.js"
const CHUNK = "/tools/demo-tool/1.0.0/assets/chunk.js"
const FRAME = "/tools/demo-tool/1.0.0/assets/frame.html"

// What astro build writes for `redirects: { "/demo-tool": "/projects/demo-tool" }`,
// byte for byte (its 3xx.js template, with the newlines compressed away).
const astroRedirect = (from: string, to: string) =>
  `<!doctype html><title>Redirecting to: ${to}</title><meta http-equiv="refresh" content="0;url=${to}"><meta name="robots" content="noindex"><link rel="canonical" href="${SITE}${to}"><body>\t<a href="${to}">Redirecting from <code>${from}</code> to <code>${to}</code></a></body>`

type Answer = {
  status?: number
  cacheControl?: string
  body?: string
  error?: string
  hang?: boolean
}

// Serves a folder the way the deploy uploads it: tools/ immutable, everything
// else must-revalidate. `answers` overrides a path: one answer for every
// request, or a list answered in order (the last one repeats). It never
// follows a redirect, so a check that would is refused, and a hanging answer
// waits until the request's own timeout gives up.
function liveSite(
  root: string,
  answers: Record<string, Answer | Answer[]> = {}
) {
  const requests: string[] = []
  const fetch: typeof globalThis.fetch = async (input, init) => {
    if (init?.redirect !== "manual")
      throw new TypeError("fetch failed", { cause: { code: "FOLLOWS" } })
    const { pathname } = new URL(String(input))
    const count = requests.filter(p => p === pathname).length
    requests.push(pathname)
    const given = answers[pathname] ?? {}
    const answer = Array.isArray(given)
      ? given[Math.min(count, given.length - 1)]
      : given
    if (answer.error)
      throw new TypeError("fetch failed", { cause: { code: answer.error } })
    if (answer.hang)
      return new Promise<Response>((_, reject) =>
        init.signal?.addEventListener("abort", () =>
          reject(init.signal?.reason)
        )
      )
    const file = path.join(
      root,
      pathname.endsWith("/") ? `${pathname}index.html` : pathname
    )
    const found = fs.existsSync(file)
    const cacheControl = pathname.startsWith("/tools/")
      ? "public, max-age=31536000, immutable"
      : "public, max-age=0, must-revalidate"
    return new Response(
      answer.body ?? (found ? fs.readFileSync(file, "utf8") : "Not found"),
      {
        status: answer.status ?? (found ? 200 : 404),
        headers: { "cache-control": answer.cacheControl ?? cacheControl },
      }
    )
  }
  return { fetch, requests }
}

async function smoke(
  site: ReturnType<typeof liveSite>,
  options: { dist?: string; attempts?: number } = {}
) {
  const lines: string[] = []
  const failures = await smokeTools({
    site: SITE,
    dist: options.dist ?? FIXTURE,
    fetch: site.fetch,
    attempts: options.attempts ?? 1,
    delayMs: 0,
    timeoutMs: 50,
    log: (line: string) => lines.push(line),
  })
  return { failures, lines }
}

const temporary: string[] = []
afterEach(() => {
  for (const dir of temporary.splice(0))
    fs.rmSync(dir, { recursive: true, force: true })
})

// A copy of the fixture in a temporary folder, changed by `change`.
function fixtureCopy(change: (dir: string) => void = () => {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "smoke-tools-"))
  temporary.push(dir)
  fs.cpSync(FIXTURE, dir, { recursive: true })
  change(dir)
  return dir
}

describe("Tool smoke test (scripts/smoke-tools.mjs)", () => {
  describe("Given the live site serves exactly what the build made", () => {
    it("Then it finds the tool's page and its redirect in the build, checks them and every tool file, and all pass", async () => {
      const site = liveSite(FIXTURE)
      const { failures, lines } = await smoke(site)
      expect(failures).toEqual([])
      expect(site.requests).toEqual([PAGE, OLD, CHUNK, FRAME, ELEMENT])
      expect(lines).toEqual([
        expect.stringMatching(
          /^ok https:\/\/example\.test\/projects\/demo-tool\/: 200, must-revalidate, sha256 [0-9a-f]{12} as in dist$/
        ),
        expect.stringMatching(
          /^ok https:\/\/example\.test\/demo-tool\/: 200, must-revalidate, sha256 [0-9a-f]{12} as in dist, forwards to \/projects\/demo-tool\/$/
        ),
        expect.stringMatching(
          /^ok https:\/\/example\.test\/tools\/demo-tool\/1\.0\.0\/assets\/chunk\.js: 200, immutable/
        ),
        expect.stringMatching(
          /^ok https:\/\/example\.test\/tools\/demo-tool\/1\.0\.0\/assets\/frame\.html: 200, immutable/
        ),
        expect.stringMatching(
          /^ok https:\/\/example\.test\/tools\/demo-tool\/1\.0\.0\/element\.js: 200, immutable/
        ),
        "All 5 tool checks passed.",
      ])
    })
  })

  // Whichever pull request lands first, the check follows the page without a config change.
  describe("Given the page still at its old address, with no redirect (before the move)", () => {
    const beforeMove = (dir: string) => {
      fs.renameSync(
        path.join(dir, "projects/demo-tool/index.html"),
        path.join(dir, "demo-tool/index.html")
      )
      fs.rmSync(path.join(dir, "projects"), { recursive: true })
    }

    it("Then it checks the page there instead", async () => {
      const dist = fixtureCopy(beforeMove)
      const site = liveSite(dist)
      expect((await smoke(site, { dist })).failures).toEqual([])
      expect(site.requests).toEqual([OLD, CHUNK, FRAME, ELEMENT])
    })
  })

  describe("Given the redirect page is exactly what astro build writes", () => {
    const astroBuilt = (dir: string) =>
      fs.writeFileSync(
        path.join(dir, "demo-tool/index.html"),
        astroRedirect(OLD, "/projects/demo-tool")
      )

    it("Then it recognises the redirect and checks it", async () => {
      const dist = fixtureCopy(astroBuilt)
      const site = liveSite(dist)
      const { failures, lines } = await smoke(site, { dist })
      expect(failures).toEqual([])
      expect(lines[1]).toMatch(/forwards to \/projects\/demo-tool\/$/)
    })

    it("Then a redirect to some other page isn't checked", async () => {
      const dist = fixtureCopy(dir =>
        fs.writeFileSync(
          path.join(dir, "demo-tool/index.html"),
          astroRedirect(OLD, "/blog")
        )
      )
      const site = liveSite(dist)
      expect((await smoke(site, { dist })).failures).toEqual([])
      expect(site.requests).toEqual([PAGE, CHUNK, FRAME, ELEMENT])
    })
  })

  // Each case passes on the true copy and fails on the broken one, naming only the broken check.
  describe.each([
    {
      when: "the page answers 404",
      at: PAGE,
      answer: { status: 404 },
      expected: "answered 404, not 200",
    },
    {
      when: "the page redirects",
      at: PAGE,
      answer: { status: 301 },
      expected: "answered 301, not 200",
    },
    {
      when: "the page lets caches skip revalidation",
      at: PAGE,
      answer: { cacheControl: "public, max-age=3600" },
      expected:
        'Cache-Control is "public, max-age=3600", without must-revalidate',
    },
    {
      when: "the page is from another build",
      at: PAGE,
      answer: { body: "<p>old page</p>" },
      expected: "differs from dist",
    },
    {
      when: "the redirect page is gone",
      at: OLD,
      answer: { status: 404 },
      expected: "answered 404, not 200",
    },
    {
      when: "the redirect page is from another build",
      at: OLD,
      answer: { body: "<p>old page</p>" },
      expected: "differs from dist",
    },
    {
      when: "a nested tool file is missing",
      at: CHUNK,
      answer: { status: 404 },
      expected: "answered 404, not 200",
    },
    {
      when: "a tool file isn't immutable",
      at: ELEMENT,
      answer: { cacheControl: "public, max-age=0, must-revalidate" },
      expected: "without immutable",
    },
    {
      when: "a tool file has other bytes",
      at: ELEMENT,
      answer: { body: "stale" },
      expected: "differs from dist",
    },
    {
      when: "a request gets no answer",
      at: ELEMENT,
      answer: { error: "ECONNRESET" },
      expected: "request failed: ECONNRESET",
    },
    {
      when: "a request hangs",
      at: ELEMENT,
      answer: { hang: true },
      expected: "request failed: The operation was aborted due to timeout",
    },
  ])("Given $when", ({ at, answer, expected }) => {
    it("Then that check fails, and passes on the true copy", async () => {
      expect((await smoke(liveSite(FIXTURE))).failures).toEqual([])
      const { failures, lines } = await smoke(
        liveSite(FIXTURE, { [at]: answer })
      )
      expect(failures).toEqual([
        expect.objectContaining({
          where: SITE + at,
          problems: [expect.stringContaining(expected)],
        }),
      ])
      expect(lines).toContain(
        `::error::${SITE}${at}: ${failures[0].problems[0]}`
      )
      expect(lines.at(-1)).toBe("1 of 5 tool checks failed.")
    })
  })

  // These fail before any request: the build can't say what to check.
  describe.each([
    {
      when: "no page is in the build any more",
      change: (dir: string) =>
        fs.rmSync(path.join(dir, "projects"), { recursive: true }),
      expected: "no page in the build loads /tools/demo-tool/1.0.0/",
    },
    {
      when: "the page stops loading the built version",
      change: (dir: string) =>
        fs.writeFileSync(
          path.join(dir, "projects/demo-tool/index.html"),
          '<script type="module" src="/tools/demo-tool/0.9.0/element.js"></script>'
        ),
      expected: "no page in the build loads /tools/demo-tool/1.0.0/",
    },
    {
      when: "the build has no version folder",
      change: (dir: string) =>
        fs.rmSync(path.join(dir, "tools/demo-tool/1.0.0"), { recursive: true }),
      expected: "found none",
    },
    {
      when: "a page loads a tool that isn't in the build at all",
      change: (dir: string) =>
        fs.rmSync(path.join(dir, "tools"), { recursive: true }),
      expected: "found none",
    },
    {
      when: "the build has two version folders",
      change: (dir: string) =>
        fs.cpSync(
          path.join(dir, "tools/demo-tool/1.0.0"),
          path.join(dir, "tools/demo-tool/0.9.0"),
          { recursive: true }
        ),
      expected: "found 0.9.0, 1.0.0",
    },
    {
      when: "the version folder is empty",
      change: (dir: string) => {
        fs.rmSync(path.join(dir, "tools/demo-tool/1.0.0"), { recursive: true })
        fs.mkdirSync(path.join(dir, "tools/demo-tool/1.0.0"))
      },
      expected: "has no files",
    },
  ])("Given $when", ({ change, expected }) => {
    it("Then the tool fails without a request, and passes on the true copy", async () => {
      expect(
        (await smoke(liveSite(FIXTURE), { dist: fixtureCopy() })).failures
      ).toEqual([])
      const site = liveSite(FIXTURE)
      const { failures, lines } = await smoke(site, {
        dist: fixtureCopy(change),
      })
      expect(failures).toEqual([
        { where: "demo-tool", problems: [expect.stringContaining(expected)] },
      ])
      expect(site.requests).toEqual([])
      expect(lines).toEqual([
        `::error::demo-tool: ${failures[0].problems[0]}`,
        "1 of 1 tool checks failed.",
      ])
    })
  })

  describe("Given CloudFront serves an old copy for the first two requests", () => {
    const staleTwice = () =>
      liveSite(FIXTURE, { [ELEMENT]: [{ body: "old" }, { body: "old" }, {}] })

    it("Then three attempts see the new copy and pass", async () => {
      const site = staleTwice()
      expect((await smoke(site, { attempts: 3 })).failures).toEqual([])
      expect(site.requests.filter(p => p === ELEMENT)).toHaveLength(3)
    })

    it("Then two attempts fail on the old copy", async () => {
      const site = staleTwice()
      const { failures } = await smoke(site, { attempts: 2 })
      expect(failures).toEqual([
        expect.objectContaining({ where: SITE + ELEMENT }),
      ])
      expect(site.requests.filter(p => p === ELEMENT)).toHaveLength(2)
    })
  })

  describe("Given a build with no tools", () => {
    it("Then it says so and passes, without a request", async () => {
      const dist = fixtureCopy(dir => {
        fs.rmSync(path.join(dir, "tools"), { recursive: true })
        fs.writeFileSync(path.join(dir, "projects/demo-tool/index.html"), "")
      })
      const site = liveSite(dist)
      const { failures, lines } = await smoke(site, { dist })
      expect(failures).toEqual([])
      expect(site.requests).toEqual([])
      expect(lines).toEqual(["No tools in the build, so nothing to check."])
    })
  })

  // The deploy job holds AWS credentials and installs nothing, so the script
  // must run from a bare checkout: no npm packages and no other repo files.
  describe("Given the deploy job runs the script alone", () => {
    it("Then it imports Node's built-ins only", () => {
      const source = fs.readFileSync("scripts/smoke-tools.mjs", "utf8")
      const imports = [...source.matchAll(/^import .* from "([^"]+)"/gm)].map(
        match => match[1]
      )
      expect(imports.length).toBeGreaterThan(0)
      expect(imports.filter(name => !name.startsWith("node:"))).toEqual([])
      expect(source).not.toMatch(/\bimport\(|\brequire\(/)
    })
  })

  // Validate builds before it tests, so a tool whose page is missing from the
  // build fails the pull request, not the deploy.
  describe("Given this build's dist/ and the tools in copy-tools.mjs (Build Verification)", () => {
    const dist = path.join(process.cwd(), "dist")

    // Every file a package ships, as copy-tools.mjs copies it (all but index.html).
    const packageFiles = (dir: string, prefix = ""): string[] =>
      fs
        .readdirSync(dir, { withFileTypes: true })
        .flatMap(entry =>
          entry.isDirectory()
            ? packageFiles(
                path.join(dir, entry.name),
                `${prefix}${entry.name}/`
              )
            : entry.name === "index.html"
              ? []
              : [prefix + entry.name]
        )

    it("Then the deploy finds exactly these tools in the build", () => {
      expect(toolsInBuild(dist)).toEqual(Object.keys(TOOLS).sort())
    })

    it.each(Object.keys(TOOLS))(
      "Then the deploy can check %s: a page loads it, and every file its package ships",
      tool => {
        const { dir, version } = toolPackage(tool)
        const base = `/tools/${tool}/${version}/`
        const checks = toolChecks(dist, tool)
        expect(checks[0].path).not.toMatch(/^\/tools\//)
        expect(
          checks
            .filter(check => check.path.startsWith(base))
            .map(c => c.path)
            .sort()
        ).toEqual(
          packageFiles(dir)
            .map(file => base + file)
            .sort()
        )
      }
    )
  })
})
