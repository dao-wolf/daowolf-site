import { describe, it, expect } from "vitest"
import stylelint from "stylelint"

// A hex colour is banned in the site's own styles, so linting it shows whether a file is checked at all.
const lint = (codeFilename: string) =>
  stylelint.lint({
    code: ":root { --x: #ffffff; }\n",
    codeFilename,
    configFile: ".stylelintrc.json",
  })

describe("Stylelint scope", () => {
  describe("Given a hex colour in a stylesheet", () => {
    it("Then a stylesheet in src/ is checked and fails", async () => {
      const result = await lint("src/styles/example.css")
      expect(result.errored).toBe(true)
    })

    it("Then a stylesheet in public/ is ignored, so the commit hook never rewrites a shipped file", async () => {
      const result = await lint("public/initiative-playbook/v2/tokens.css")
      expect(result.results[0]?.ignored).toBe(true)
      expect(result.errored).toBe(false)
    })
  })
})
