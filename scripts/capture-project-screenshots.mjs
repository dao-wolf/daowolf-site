// Makes each project page's link-preview image, public/projects/<slug>/og.png: its card's drawn cover beside its
// name and purpose, at 1200×630. Rerun it after changing a cover, a name or a purpose; a test fails while one is
// missing. After changing a cover, also change its coverAlt in src/data/projects.ts, the image's alt text.
// It also captures each embedded tool on its page, at its landing screen and mid-use, into a temp folder,
// to see how a release looks. Each tool opens in a fresh browser, so no saved progress changes the shot, and with
// fixed random numbers, so a rerun picks the same questions. Never part of `pnpm build`, which stays free of a
// browser and the network.
//
//   pnpm build && pnpm screenshots          serves dist/ with `astro preview` on a free port
//   pnpm screenshots http://localhost:4321  uses a server that's already running, on this checkout's build
//
// First run on a machine: `pnpm exec playwright install chromium`.

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { chromium } from "@playwright/test"
import { preview } from "astro"
import { projects } from "../src/data/projects.ts"
import { TOOLS, toolPackage } from "./copy-tools.mjs"
import { ogFingerprint } from "./og-fingerprint.mjs"

// Its own folder per run, so two worktrees running at once can't swap shots.
const COMPARE = mkdtempSync(join(tmpdir(), "project-screenshots-"))
// Each link preview's fingerprint, by slug (og-fingerprint.mjs)
const OG_IMAGES = "scripts/og-images.json"
// The tool's full width, cut to 16:10 from its top.
const CARD_RATIO = 10 / 16

// How to play each tool to its mid-use shot, by its slug in src/data/projects.ts, which lists the projects and
// their pages. The slug is also the tool's folder under /tools/ and its element's tag.
const RECIPES = {
  "system-design-quest": {
    landed: tool =>
      tool.getByRole("heading", { name: "Your quest map" }).waitFor(),
    play: playQuest,
  },
  "aptitude-training": {
    landed: tool => tool.getByRole("heading", { name: "Full test" }).waitFor(),
    play: playAptitude,
  },
}

// The second challenge of chapter 1, after a right answer to the first: points on the board, answers half-picked.
async function playQuest(tool, page) {
  const [order, pickAll] = (await questChapters(page))[0].challenges
  await tool.getByRole("button", { name: "Play" }).first().click()
  await tool.getByText(order.prompt).waitFor()
  await putInOrder(tool, order.items)
  await tool.getByRole("button", { name: /Sure/ }).click()
  await tool.getByRole("button", { name: "Check" }).click()
  await tool.getByRole("button", { name: /Next/ }).click()
  await tool.getByText(pickAll.prompt).waitFor()
  await tool.getByRole("button", { name: /Fairly/ }).click()
  for (const i of pickAll.correct.slice(0, -1)) {
    await tool
      .getByRole("button", { name: pickAll.options[i], exact: true })
      .click()
  }
}

// The game's challenges, from the chapters.json served next to its script.
async function questChapters(page) {
  const script = await page
    .locator('script[src$="/element.js"]')
    .getAttribute("src")
  const response = await page.request.get(
    new URL("chapters.json", new URL(script, page.url())).href
  )
  return (await response.json()).chapters
}

// Answers an order challenge with its "Move up" buttons.
async function putInOrder(tool, items) {
  for (const [want, item] of items.entries()) {
    const at = (await tool.locator("li .txt").allInnerTexts()).indexOf(item)
    for (let row = at; row > want; row--) {
      await tool
        .locator("li")
        .nth(row)
        .getByRole("button", { name: "Move up" })
        .click()
    }
  }
}

// Question 8 of the 50-question test, 2:10 in, with an answer picked. The page's clock pauses before Start, so the
// countdown reads 12:50 however long the clicks take.
async function playAptitude(tool, page) {
  await tool.getByRole("button", { name: /Mixed sprint/ }).click()
  await tool
    .getByRole("button", { name: "Continue to the worked example" })
    .click()
  await tool.getByRole("button", { name: "Skip practice" }).click()
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000))
  await tool.getByRole("button", { name: "Start" }).click()
  for (let question = 1; question < 8; question++) {
    await tool.getByRole("radio").first().check()
    await tool.getByRole("button", { name: "Next" }).click()
  }
  await tool.getByRole("radio").nth(1).check()
  await page.clock.runFor("02:10")
}

// A fixed seed for Math.random and crypto.getRandomValues (mulberry32), so each run deals the same questions.
function fixRandomNumbers() {
  let seed = 20261028
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
  Math.random = next
  crypto.getRandomValues = array => {
    for (let i = 0; i < array.length; i++)
      array[i] = Math.floor(next() * 2 ** 32)
    return array
  }
}

// Scrolls the tool to the top of the window. The site sets `scroll-behavior: smooth` and a tool may still be
// gliding to what it just showed, so this scrolls instantly and repeats until 100 ms pass without movement. It
// waits here rather than on the page's timers, which stop while the page's clock is paused.
async function scrollToTool(page, tool) {
  const scrollY = () => page.evaluate(() => window.scrollY)
  for (let tries = 0; tries < 20; tries++) {
    await tool.evaluate(el =>
      el.scrollIntoView({ block: "start", behavior: "instant" })
    )
    const y = await scrollY()
    await sleep(100)
    if ((await scrollY()) === y) return
  }
  throw new Error("The page kept scrolling")
}

async function shoot(page, tool, file) {
  await scrollToTool(page, tool)
  await page.evaluate(() => document.fonts.ready.then(() => true))
  const box = await tool.boundingBox()
  const clip = { ...box, height: Math.min(box.height, box.width * CARD_RATIO) }
  await page.screenshot({ path: file, clip, animations: "disabled" })
}

// Why a project can't be shot from this build, if it can't.
function skipReason(project) {
  if (!RECIPES[project.slug]) return "this script has no recipe for it"
  if (!existsSync(join("dist", project.href, "index.html")))
    return `dist/ has no page at ${project.href}`
}

async function capture(browser, base, project) {
  const skip = skipReason(project)
  if (skip) {
    console.warn(`${project.slug}: skipped, ${skip}`)
    return
  }
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
  })
  context.setDefaultTimeout(10_000)
  await context.addInitScript(fixRandomNumbers)
  const page = await context.newPage()
  // Time runs until a tool pauses it (playAptitude).
  await page.clock.install()
  try {
    const response = await page.goto(new URL(project.href, base).href)
    if (!response.ok())
      throw new Error(`${project.href} answered ${response.status()}`)
    await checkVersion(page, project.slug)
    await shootBoth(page, project.slug, RECIPES[project.slug])
  } finally {
    await context.close()
  }
}

// Fails unless the page loads this checkout's installed version of the tool, so an old dist/, or a URL that
// reaches another worktree's server, can't make the card.
async function checkVersion(page, slug) {
  const version = TOOLS[slug] ? toolPackage(slug).version : "none installed"
  const scripts = page.locator(`script[src*="/tools/${slug}/${version}/"]`)
  if ((await scripts.count()) === 0)
    throw new Error(
      `${slug}: the page doesn't load the installed version (${version}). Run \`pnpm build\`, or use this checkout's server`
    )
}

// The landing and mid-use shots.
async function shootBoth(page, slug, recipe) {
  const tool = page.locator(slug)
  await recipe.landed(tool)
  const shots = { landing: join(COMPARE, `${slug}-landing.png`) }
  await shoot(page, tool, shots.landing)
  await recipe.play(tool, page)
  shots["mid-use"] = join(COMPARE, `${slug}-mid-use.png`)
  await shoot(page, tool, shots["mid-use"])
  console.log(`${slug}:\n  ${Object.values(shots).join("\n  ")}`)
}

// The link-preview images, laid out on the built /projects/ page itself, so each cover, font and colour is the
// site's own: for each card, its cover moves beside the project's name and purpose, over the page. Each image's
// fingerprint goes in og-images.json, which a test checks against the build.
async function shareImages(browser, base) {
  const url = new URL("/projects/", base).href
  const built = readFileSync("dist/projects/index.html", "utf8")
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
  try {
    // A server for another checkout would put its covers in this one's images
    if ((await (await page.request.get(url)).text()) !== built)
      throw new Error(
        `${url} isn't serving this checkout's dist/: run \`pnpm build\`, or use this checkout's server`
      )
    await page.goto(url)
    await page.addStyleTag({ content: SHARE_STYLE })
    const fingerprints = {}
    for (const { slug, name, purpose, href } of projects) {
      const fonts = await page.evaluate(
        async ([name, purpose, href]) => {
          document.querySelector(".share")?.remove()
          const share = document.createElement("div")
          share.className = "share"
          share.innerHTML = `<div class="share-text"><p class="share-site">daowolf.com · free tool</p><h1></h1><p></p></div>`
          share.querySelector("h1").textContent = name
          share.querySelector("h1 + p").textContent = purpose
          share.append(
            document.querySelector(
              `.project-card:has(h2 a[href="${href}"]) .project-cover`
            )
          )
          document.body.append(share)
          const faces = ["800 66px Outfit", "500 17px 'JetBrains Mono'"]
          await Promise.all(faces.map(face => document.fonts.load(face)))
          return faces.every(face => document.fonts.check(face))
        },
        [name, purpose, href]
      )
      if (!fonts)
        throw new Error(
          `${slug}: the site's fonts didn't load, so the preview would use others`
        )
      const file = join("public/projects", slug, "og.png")
      mkdirSync(dirname(file), { recursive: true })
      await page.screenshot({ path: file })
      fingerprints[slug] = ogFingerprint(built, href)
      console.log(`${slug}: ${file}`)
    }
    writeFileSync(OG_IMAGES, `${JSON.stringify(fingerprints, null, 2)}\n`)
  } finally {
    await page.close()
  }
}

// The link-preview layout, in the site's tokens (global.css).
const SHARE_STYLE = `
  .share { position: fixed; inset: 0; z-index: 1000; background:
    radial-gradient(circle at 100% 0%, var(--border-luxury), transparent 50%),
    radial-gradient(circle at 0% 100%, var(--accent-glow-subtle), transparent 45%), var(--bg-primary); }
  .share::after { content: ""; position: absolute; inset: auto 0 0; height: 8px; background: var(--accent-gradient); }
  .share-text { position: absolute; inset: 0 auto 0 64px; width: 500px; display: flex; flex-direction: column;
    justify-content: center; gap: 20px; }
  .share-text * { margin: 0; }
  .share-site { font-family: var(--font-mono); font-size: 20px; letter-spacing: 0.14em; text-transform: uppercase;
    color: var(--accent-secondary); }
  .share h1 { font-size: 66px; line-height: 1; font-weight: 800; letter-spacing: -0.035em; color: var(--text-primary); }
  .share h1 + p { font-size: 26px; line-height: 1.35; color: var(--text-secondary); }
  .share .project-cover { position: absolute; top: 140px; right: 48px; width: 560px; overflow: hidden;
    border: 1px solid var(--border-color); border-radius: 22px; box-shadow: var(--shadow-card); }
`

async function main() {
  if (!existsSync("dist/index.html"))
    throw new Error("No build: run `pnpm build` first")
  let base = process.argv[2]
  let server
  if (!base) {
    server = await preview({ root: process.cwd(), logLevel: "warn" })
    base = `http://localhost:${server.port}/`
  }
  const browser = await chromium.launch()
  try {
    await shareImages(browser, base)
    for (const project of projects) await capture(browser, base, project)
  } finally {
    await browser.close()
    await server?.stop()
  }
}

await main()
