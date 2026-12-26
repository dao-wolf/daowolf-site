// @ts-check
import { fileURLToPath } from "node:url"
import { defineConfig } from "astro/config"
import react from "@astrojs/react"
import mdx from "@astrojs/mdx"
import sitemap from "@astrojs/sitemap"
import { satteri } from "@astrojs/markdown-satteri"
import { cleanHeadingIdsPlugin } from "./src/lib/headingIds.mjs"
import { isListed } from "./src/lib/sitemapFilter.mjs"
import {
  readFacts,
  lastmodTable,
  lastmodSerializer,
} from "./src/lib/sitemapDates.mjs"

// When each page last changed, read from the pages' own sources (src/lib/sitemapDates.mjs).
const lastmod = lastmodTable(
  readFacts(fileURLToPath(new URL(".", import.meta.url)))
)

// https://astro.build/config
export default defineConfig({
  site: "https://daowolf.com",
  output: "static",
  // Astro 7 defaults to 'jsx', which drops whitespace at line breaks next to
  // elements (e.g. "talk," + a link on the next line in initiative-playbook).
  compressHTML: true,
  redirects: {
    // PERMANENT: never remove (Oleg, 28 Oct 2026). The Quest moved under
    // /projects/ on 28 Oct 2026 and its first address must keep working.
    // A static site can't send a 301, so this builds a page that forwards at
    // once. SystemDesignQuest.test.ts pins it.
    "/system-design-quest": "/projects/system-design-quest/",
  },
  integrations: [
    react(),
    mdx(),
    sitemap({ filter: isListed, serialize: lastmodSerializer(lastmod) }),
  ],
  vite: {
    // Pin the tsconfig, so module lookups never climb into a parent folder's config.
    // Without this, tests fail when the repo is checked out inside a folder that has
    // its own tsconfig.json which can't be loaded from there.
    tsconfig: "./tsconfig.json",
    build: {
      // Keep CSS syntax that Astro 5 (Vite 6) produced, e.g. (max-width: 768px)
      // rather than (width <= 768px), which Safari only supports from 16.4.
      cssTarget: ["chrome87", "edge88", "firefox78", "safari14"],
    },
  },
  markdown: {
    // Astro's own Markdown processor, with one addition: heading ids without invisible characters or a leading
    // emoji (src/lib/headingIds.mjs).
    processor: satteri({ hastPlugins: [cleanHeadingIdsPlugin()] }),
    shikiConfig: {
      theme: "dracula",
    },
  },
})
