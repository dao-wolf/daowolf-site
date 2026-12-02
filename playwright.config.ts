import { defineConfig, devices } from "@playwright/test"

// Browser tests of the built site, with its embedded tools (e2e/). Pages come from the build (SITE_DIST,
// default dist/), so tests follow a page that moves and cover a new tool page as soon as it's built.
//
//   pnpm build && pnpm e2e                    serves dist/ with `astro preview` on a free port
//   BASE_URL=https://daowolf.com pnpm e2e     the deployed site, with SITE_DIST set to the build it serves
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    // global-setup.ts sets it when it serves dist/ itself.
    baseURL: process.env.BASE_URL,
    trace: "retain-on-failure",
  },
  // Chromium only, on a phone and a desktop. layout.spec.ts sets its own widths, so only "widths" runs it.
  projects: [
    {
      name: "phone",
      use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } },
      testIgnore: /layout\.spec/,
    },
    {
      name: "desktop",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 800 },
      },
      testIgnore: /layout\.spec/,
    },
    {
      name: "widths",
      use: { ...devices["Desktop Chrome"] },
      testMatch: /layout\.spec/,
    },
  ],
})
