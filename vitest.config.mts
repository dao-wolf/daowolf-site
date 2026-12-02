/// <reference types="vitest" />
import { getViteConfig } from "astro/config"
import { existsSync, readFileSync } from "node:fs"
import { parseEnv } from "node:util"

/**
 * Build-verification tests read dist/, which `astro build` produces with the
 * env files for production mode. Load the same files here so tests see the
 * env the build saw (e.g. GA_TRACKING_ID in a local .env). As in Vite, later
 * files override earlier ones and real environment variables win.
 */
const buildEnvFiles = [
  ".env",
  ".env.local",
  ".env.production",
  ".env.production.local",
]
const fileEnv: Record<string, string> = Object.assign(
  {},
  ...buildEnvFiles
    .filter(existsSync)
    .map(file => parseEnv(readFileSync(file, "utf8")))
)
const buildEnv = Object.fromEntries(
  Object.entries(fileEnv).filter(([key]) => process.env[key] === undefined)
)

export default getViteConfig({
  // @ts-ignore - test config is valid for Vitest
  test: {
    include: ["src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],
    exclude: ["node_modules", "dist", ".idea", ".git"],
    env: buildEnv,
  },
})
