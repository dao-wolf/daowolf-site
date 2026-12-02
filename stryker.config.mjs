// Mutation testing: Stryker changes the site's own scripts on purpose, and the unit tests (Vitest) must
// notice. src/data holds data, apart from toolFacts.ts; src/lib holds the blog's pure logic (reading time first); the
// pages are covered by the browser tests.
/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  // Listed explicitly: pnpm keeps them out of reach of auto-discovery.
  plugins: ["@stryker-mutator/vitest-runner"],
  testRunner: "vitest",
  vitest: { configFile: "vitest.config.mts" },
  mutate: [
    "scripts/*.mjs",
    "src/data/toolFacts.ts",
    "src/lib/*.ts",
    "src/lib/*.mjs",
    // The visit counter's AWS pieces (infra/counter): the edge check and its build. The shared message definition
    // is src/lib/counterMessage.mjs, above.
    "infra/counter/build.mjs",
    "infra/counter/edge/handler.js",
    // The Lambdas' logic, with the AWS calls passed in. The files that only connect them to the SDK
    // (lambda/*-index.mjs) have no logic and can't load without it.
    "infra/counter/lambda/*.mjs",
    "!infra/counter/lambda/*-index.mjs",
    // The screenshot script runs a browser as soon as it's imported, so no unit test can load it yet. Remove
    // this line once its helpers are exported and its run is guarded, as in copy-tools.mjs.
    "!scripts/capture-project-screenshots.mjs",
  ],
  // Stryker would otherwise add "// @ts-nocheck" to every JavaScript file in its copy of the repo, built
  // tools included, and the tests that compare dist/tools/ with the npm package byte for byte would fail.
  // There's no TypeScript checker here to need it.
  disableTypeChecks: false,
  // First full runs, 28 Oct 2026: copy-tools.mjs 100% (21 of 21 reachable mutants caught), and 86.4% once
  // smoke-tools.mjs was added (223 of 258). break fails the run below 85, about 3 more survivors; raise it as
  // the tests get stronger. low matches it, so a failing score always shows red.
  thresholds: { high: 95, low: 85, break: 85 },
  reporters: ["clear-text", "progress", "html", "json"],
  // GitHub's standard runners have few cores, and the owner's Mac caps heavy jobs at 2.
  concurrency: 2,
  timeoutMS: 10000,
}
