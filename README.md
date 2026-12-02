# DAO Wolf Den

Source code for [daowolf.com](https://daowolf.com): a portfolio and blog built with Astro, in the Obsidian Seal dark theme.

## Tech stack

- **Framework**: Astro 7.x (static site generation)
- **Styling**: custom CSS with design tokens only
- **Content**: Markdown and MDX through content collections
- **Testing**: Vitest and Cheerio on the built HTML, Playwright and axe in a browser, Stryker for mutation tests
- **Deployment**: S3 and CloudFront, from GitHub Actions with OpenID Connect (no AWS keys are stored in GitHub)

## Quick start

```bash
pnpm install && pnpm dev
# -> http://localhost:4321
```

Node 24 (see `.nvmrc`) and pnpm 10.26.1 are required.

## Key commands

- **Dev**: `pnpm dev`
- **Build**: `pnpm build`
- **Preview**: `pnpm preview`
- **Test**: `pnpm test` (build first)
- **Browser tests**: `pnpm e2e` (see [e2e/README.md](./e2e/README.md))
- **Type check**: `pnpm type-check`
- **Format**: Prettier runs on staged files at each commit (lint-staged)

## Key directories

- `src/content/blog/`: blog posts (content collections)
- `src/components/`: Astro and React components
- `src/pages/`: file-based routing
- `src/styles/global.css`: every design token
- `e2e/`: browser tests
- `infra/counter/`: the AWS template and code for the cookie-free visit counter

## For agents and contributors

[AGENTS.md](./AGENTS.md) has the rules for code, tests, dependencies and pull requests. The owner keeps the brand guide, the decision records, the deploy runbook and the testing notes privately.

## Features

- **Zero JavaScript by default**: plain HTML and CSS for content pages
- **Islands**: interactive components only where needed
- **SEO**: Open Graph tags for link previews, structured data
- **Accessible**: ARIA labels, semantic HTML
- **Mobile-friendly**: responsive design with a menu that works without JavaScript

## Deployment

Commits are checked by Husky hooks. A push to `main` builds the site and, once the repository variable `DEPLOY_ENABLED` is `true`, deploys it to S3 and invalidates CloudFront. The AWS role, bucket and distribution are repository secrets.

## Licence

All rights reserved. See [LICENSE](LICENSE).
