# Browser tests

Playwright and axe-core, in Chromium, against the built site with its real tool packages. Vitest's tests in
`src/tests/` read the built HTML; these load it in a browser.

```bash
pnpm build && pnpm e2e        # serves dist/ with astro preview on a free port
pnpm exec playwright show-report
```

Build without `GA_TRACKING_ID` (the setup refuses a build with the analytics tag).

`consent.spec.ts` needs a build with the analytics banner, so it skips on that build. CI runs it after each deploy,
and on a PR that touches the banner, against a second build with a made-up ID (`main.yml`). To check it yourself, do
the same (the setup then treats the build as deployed):

```bash
GA_TRACKING_ID=G-TEST000000 pnpm build && pnpm preview --port 4399 &
BASE_URL=http://localhost:4399 pnpm exec playwright test e2e/consent.spec.ts --workers=2
pnpm build   # without the ID again before committing
```

| File              | What it checks                                                                                                                                                                                                          |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tools.spec.ts`   | Each tool page, at phone (390px) and desktop (1280px) size: the tool renders, styled; one short journey; keyboard focus shows; no serious or critical axe problems in the tool                                          |
| `layout.spec.ts`  | Key pages and tool pages at 320, 375, 390, 768 and 1280px: nothing cut off at the right; at 768px and below, a tool's sticky bar stops clear of the menu button                                                         |
| `consent.spec.ts` | The analytics banner (ADR 009), on a build that has it: nothing goes to Google before Accept; answers hold; "Cookie settings" reopens it; Reject deletes GA's cookies; GPC                                              |
| `site.spec.ts`    | Every installed tool has a page; `/system-design-quest` keeps opening the game (a permanent address); axe on the shared layout and the key pages                                                                        |
| `fixtures.ts`     | Every test also fails on a console error, a failed request or a request to another site. Google Analytics calls are answered locally, and fail the test on a local build, which has no analytics tag                    |
| `known-issues.ts` | What fails today, with reasons: layout checks skipped (`test.fixme`; none today), and the axe rules each page fails, so any new rule fails and a fixed one must be deleted. `E2E_RUN_KNOWN=1 pnpm e2e` ignores the list |
| `tools/<tool>.ts` | Each tool's journey                                                                                                                                                                                                     |

## Blog features on a stand-in post

A blog feature is checked on the stand-in post, `src/content/blog/_fixtures/section-nav-stand-in/`. Only a test build
with `BLOG_TEST_FIXTURES=1` renders it, so it never reaches `dist/`. `standIn.ts` builds that site into a temporary
folder and serves it; `stand-in.spec.ts` shows how a spec uses it. The stand-in holds no text of a real post.

## Adding a tool

Tool pages are found in the build: any page that loads a script from `/tools/<tool>/<version>/` and holds
`<tool>` is a tool page, wherever it lives. A new tool page therefore gets the render, focus, axe, overflow
and request checks as soon as it's built. It also needs a journey:

1. Add `e2e/tools/<tool>.ts`, exporting a `ToolJourney` (see `tools/index.ts`): `landed` waits for the first
   screen; `play` starts, answers one question and expects the feedback a person would read, on screen (`expectOnScreen`); `sticky` names
   the screen with a sticky bar (`"landed"`, a function that gets there, or `false`).
2. List it in `JOURNEYS` in `e2e/tools/index.ts`. Without it, the tool's journey and sticky-bar tests fail and
   say so.
3. Run `pnpm build && pnpm e2e`, then prove the journey can fail: break the tool (for example hide its
   feedback) and check the test goes red.

Keep the journey short and use roles and visible text, and keep it read-only: after each deploy it runs against daowolf.com, so it must never send anything anywhere. Deep journeys belong in the tool's own repo.

## After a deploy

`.github/workflows/browser-live.yml` runs the same specs against https://daowolf.com once a deploy succeeds,
with `BASE_URL` set to the site and `SITE_DIST` to the build that was deployed, then runs the tool journeys
four more times each to catch races. If a newer deploy has already replaced that build, it stops and leaves the check to the newer run. It also runs by hand (Actions, "Live browser check", Run workflow).
