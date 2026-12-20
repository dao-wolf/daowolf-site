// The Initiative Playbook board at /initiative-playbook/: what a pack or an imported file can and can't do to it.
// The pure rules are tested in src/tests/InitiativePlaybookCore.test.ts; these load the board in a browser.

import type { Page } from "@playwright/test"
import { expect, test } from "./fixtures"

const PAGE = "/initiative-playbook/"
const STORAGE_KEY = "td:v2:daowolf"
// A sticky in the first phase that the sample board has already answered Yes.
const STICKY = "g-idea-outcomes"

const board = (page: Page) => page.locator("triple-diamond-playbook")
const sticky = (page: Page, id = STICKY) =>
  board(page).locator(`[data-item="${id}"]`)
const editor = (page: Page) =>
  board(page).getByRole("region", { name: /^Map:/ })
const saved = (page: Page) =>
  page.evaluate(key => localStorage.getItem(key), STORAGE_KEY)

async function open(page: Page) {
  await page.goto(PAGE)
  await expect(sticky(page)).toBeVisible()
}

async function openEditor(page: Page) {
  await sticky(page).click()
  await expect(editor(page)).toBeVisible()
}

// The one answer the editor's dialogs get: accept, and keep what they said.
function collectAlerts(page: Page) {
  const messages: string[] = []
  page.on("dialog", dialog => {
    messages.push(dialog.message())
    void dialog.accept()
  })
  return messages
}

const importFile = (page: Page, name: string, text: string) =>
  board(page)
    .locator("[data-import]")
    .setInputFiles({
      name,
      mimeType: "application/json",
      buffer: Buffer.from(text),
    })

test.describe("Given a pack whose emojis hold markup", () => {
  // Short enough to pass the pack's length check, so the page's own escaping is what's tested.
  const MARKUP = "<i>e</i>"

  test("Then the markup shows as text and never becomes part of the page", async ({
    page,
  }) => {
    await page.route("**/initiative-playbook/pack.json", async route => {
      const pack = await (await route.fetch()).json()
      for (const entry of [...pack.signals, ...pack.markers])
        entry.emoji = MARKUP
      await route.fulfill({ json: pack })
    })
    await open(page)
    await openEditor(page)

    // The editor's toggles and the sticky's tags first, then each view's legend.
    await expect(board(page).locator("i")).toHaveCount(0)
    await expect(board(page).getByText(MARKUP).first()).toBeVisible()
    for (const view of ["Heat & cold map", "Emoji heat map", "Plain map"]) {
      const button = board(page).getByRole("button", {
        name: view,
        exact: true,
      })
      await button.click()
      await expect(button).toHaveAttribute("aria-pressed", "true")
      await expect(board(page).locator("i")).toHaveCount(0)
    }
  })
})

test.describe("Given a sticky is open and an import fails", () => {
  const BAD_FILES = {
    "text that is not JSON": "this is not json",
    "JSON that is not an initiative": JSON.stringify({ schema: 2, title: "x" }),
  }

  for (const [kind, text] of Object.entries(BAD_FILES)) {
    test(`Then ${kind} leaves the board, the open sticky and the saved work as they were`, async ({
      page,
    }) => {
      const alerts = collectAlerts(page)
      await open(page)
      await openEditor(page)
      // Make a change so there is saved work to protect.
      await editor(page)
        .getByRole("button", { name: "No", exact: true })
        .click()
      const before = await saved(page)
      expect(before).not.toBeNull()

      await importFile(page, "bad.json", text)
      await expect.poll(() => alerts.length).toBe(1)
      expect(alerts[0]).toContain("isn't a valid initiative")

      await expect(editor(page)).toBeVisible()
      expect(await saved(page)).toBe(before)

      // The open sticky still takes changes, and they go to it.
      await editor(page)
        .getByRole("button", { name: "Yes", exact: true })
        .click()
      await expect(sticky(page)).toHaveClass(/\byes\b/)
      const after = JSON.parse((await saved(page)) ?? "{}")
      expect(Object.keys(after.items)).not.toContain("null")
      expect(after.items[STICKY].agreed).toBe("yes")
    })
  }

  test("Then a valid file still replaces the board and closes the sticky", async ({
    page,
  }) => {
    collectAlerts(page)
    await open(page)
    await openEditor(page)
    const initiative = JSON.parse((await saved(page)) ?? "null") ?? {
      schema: 2,
      pack: "initiative-playbook",
      title: "x",
      statement: "",
      created: "2026-01-01",
      items: {},
    }
    initiative.title = "Imported on purpose"
    await importFile(page, "good.json", JSON.stringify(initiative))
    await expect(board(page).locator('[data-field="title"]')).toHaveValue(
      "Imported on purpose"
    )
    await expect(editor(page)).toHaveCount(0)
  })
})

test.describe("Given a comment is half typed on the open sticky", () => {
  test("Then answering, flagging or marking keeps the text", async ({
    page,
  }) => {
    await open(page)
    await openEditor(page)
    const box = editor(page).getByRole("textbox", { name: "Add a comment" })
    await box.fill("A question I haven't sent yet")

    for (const attr of ["data-agree", "data-signal", "data-marker"]) {
      await editor(page).locator(`[${attr}]`).first().click()
      await expect(box).toHaveValue("A question I haven't sent yet")
    }
  })

  test("Then sending it clears the box, and another sticky starts empty", async ({
    page,
  }) => {
    await open(page)
    await openEditor(page)
    const box = editor(page).getByRole("textbox", { name: "Add a comment" })
    await box.fill("Sent")
    await editor(page).getByRole("button", { name: "Add", exact: true }).click()
    await expect(editor(page).getByText("Sent")).toBeVisible()
    await expect(box).toHaveValue("")

    await box.fill("Left behind")
    await sticky(page, "g-idea-success").click()
    await expect(
      editor(page).getByRole("textbox", { name: "Add a comment" })
    ).toHaveValue("")
  })
})
