# Agent instructions

Rules for any AI agent (and any person) working on daowolf.com. `CLAUDE.md` imports this file, so Claude Code loads all of it.

## Project

- **DAO Wolf Den**, Oleg's portfolio and blog at https://daowolf.com: a static Astro 7 site with the "Obsidian Seal" dark theme. The owner keeps the brand guide, the decision records (cited as "ADR 008" and so on in code comments), the deploy runbook and the testing notes privately.
- pnpm 10.26.1 (required). Node 24 LTS, set in `.nvmrc` and read by CI.
- The embedded tools (System Design Quest, Aptitude Training) come from versioned npm packages and live under `/projects/<name>/`.
- This repository is public. Commit messages, pull requests and CI logs are visible to anyone, so keep internal reasoning, owner decisions, research and anything about the owner's job search out of them.

## Commands

```bash
pnpm dev           # dev server at http://localhost:4321
pnpm build         # production build into dist/
pnpm preview       # serve the build
pnpm test          # Vitest on dist/ (build first)
pnpm e2e           # browser tests of the build, tools included (e2e/README.md)
pnpm mutate        # Stryker on scripts/*.mjs (CI: mutation.yml)
pnpm type-check    # strict TypeScript
pnpm lint:css      # design-token check (lint:css:fix to fix)
pnpm screenshots   # recapture the project card screenshots
```

## Where things are

- `src/pages/`: routes. `src/layouts/Layout.astro`: the page shell. `src/components/`: `.astro`, or `.tsx` for islands.
- `src/content/blog/` and `src/content.config.ts`: blog posts. A folder's `index.md(x)` frontmatter `slug` sets the URL; a leading `_` keeps it unpublished.
- `src/styles/global.css`: every design token. `src/data/projects.ts`: the one list of projects.
- `src/tests/`: build tests. `src/__tests__/`: CSS and design tests. `e2e/`: browser tests. `scripts/`: build scripts. `infra/counter/`: the visit counter's AWS template and code.

## Rules for code

1. **Zero JavaScript by default.** Use `.astro` components. Use React (`.tsx`) only for an interactive island, with a `client:*` directive (usually `client:load`). Without one it renders as static HTML. The consent banner's small inline script is a bounded exception.
2. **Design tokens only.** Every colour, font and spacing value is a variable from `src/styles/global.css`. Stylelint blocks hex and rgb values. Put component CSS in a scoped `<style>` block. `global.css` holds tokens and truly global rules only.
3. **No inline `style=` attributes.** Stylelint lints them and fails the build. Use a scoped class.
4. **No generic class names** such as `.section` or `.card` in components or tool pages. `global.css` has unscoped generic classes that restyle anything sharing the name, even inside an SVG.
5. **Sticky elements** use `top: var(--sticky-top)`, so they clear the fixed menu button at 768px and below.
6. **Grids:** `repeat(auto-fill, minmax(min(280px, 100%), 1fr))`. A bare `minmax(280px, 1fr)` overflows a 320px screen.
7. **Redirects** are HTML pages, not HTTP 301s. Give Astro the trailing-slash target (`/projects/x/`), so the canonical matches the sitemap. The forwarding page drops query strings and `#fragments`.
8. **One list of projects:** scripts and pages read `src/data/projects.ts`. Don't add a second list.
9. **Copy:** never write "no tracking". The site runs Google Analytics behind the consent banner. Say "Runs in your browser" instead.
10. **Browser APIs** (`window`, `document`) belong in `<script>` tags or island code, never in an `.astro` frontmatter, which runs at build time.

## Tests

- **Outside-in TDD:** write a failing test for what a visitor sees, make it pass with the smallest change, then refactor.
- **Build first:** `pnpm test` reads `dist/` with Cheerio. Write Given-When-Then `describe` blocks; copy the pattern from an existing file in `src/tests/`.
- **Browser tests** (`pnpm e2e`: Playwright and axe) load every tool page found in `dist/` and the key pages at several widths. A new tool needs one journey file (`e2e/README.md`). CI runs them on each pull request and against daowolf.com after each deploy (`browser-live.yml`).
- **Small text:** run the e2e axe check locally. It catches contrast failures that the Vitest checks miss.
- **No real identifiers:** `src/tests/NoRealIdentifiers.test.ts` fails on any AWS account number, ARN, access key, CloudFront ID or email address in a tracked file that is not on the made-up list in `src/tests/support/identifiers.ts`. A test sample must be invented, never copied from a real setting.
- **Mutation tests** (`pnpm mutate`) change `scripts/*.mjs`, the blog's pure logic and the counter's code; the unit tests must notice.
- **Pre-commit** runs type-check, the tests and lint-staged (Prettier and Stylelint).

## Dependencies and the lockfile

- **7-day rule:** pnpm refuses versions published less than 7 days ago (`minimumReleaseAge` in `pnpm-workspace.yaml`, matching Dependabot's cooldown). `ERR_PNPM_NO_MATURE_MATCHING_VERSION` means wait, or add one dated exception for an urgent fix.
- **Exceptions:**
  - A `minimumReleaseAgeExclude` entry lasts 7 days and says `Delete after <ISO UTC>`.
  - pnpm honours one entry per package name, so replace the old line rather than add a second.
- **Review the lockfile diff.** CI's `pnpm install --frozen-lockfile` doesn't re-apply the age or trust rules, so the lockfile diff is the real supply-chain check.
- **Rebasing a branch that changes `package.json` or `pnpm-lock.yaml`:**
  - take main's lockfile, run `pnpm install`, and check that main's fixed versions survived;
  - after a rebase with no conflict, still copy main's lockfile, run `pnpm install` and `cmp` the two.
- **Playwright is pinned at 1.56.1** on purpose (`@playwright/test` in `package.json`), in its own Dependabot group. Upgrade it deliberately, and check that the lockfile's `playwright` and `playwright-core` move to the same version.

## Pull requests and CI

- Write the description from `.github/pull_request_template.md`, including when you use `gh pr create --body-file`. The template sets the length and picture rules.
- In workflows, pin every action to a full commit SHA with a version comment. Pass `${{ }}` values to `run:` scripts through `env`.

## Deploy

- Only CI deploys. A push to `main` runs `main.yml`:
  - **Build** uploads `dist/`;
  - **Deploy** uses GitHub OIDC (no stored AWS keys) to sync the build to S3, invalidate CloudFront, remove superseded files and smoke-test daowolf.com. It runs only while the repository variable `DEPLOY_ENABLED` is `true`.
- The Deploy job runs in the `production` environment (limited to `main`). Its name is part of the OIDC token's subject, which the AWS trust policy matches.
- The AWS role, bucket and distribution are repository secrets, not variables: this repository is public, and GitHub masks a secret's value in logs but not a variable's. Never print them or put them in a file.
- `browser-live.yml` then runs the browser tests against the live site.
- Content-hashed `_astro/*` files are cached as immutable; everything else is `max-age=0, must-revalidate`.
