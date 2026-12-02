// The visit counter's Lambda. It checks the request with the shared message definition and adds 1 to the day's
// totals in the table. It reads only the query string and the method: never the headers, cookies or source address,
// so no visitor's address can reach the table, a log or a response. The table write and the list of the site's pages
// are passed in (see counter-index.mjs), so the logic runs in the tests without the SDK.
//
// A page is counted under its own name only if it is on that list. Any other well-formed path is counted as
// "page#other", so no text a visitor makes up can become a name in the table, which keeps names for good.

import { validateQuery } from "../../../src/lib/counterMessage.mjs"

const reply = statusCode => ({
  statusCode,
  headers: { "cache-control": "no-store" },
  body: "",
})

/** The totals a message adds to, by sort key. A tagged check hit adds to its own total and to no other. */
function sortKeysFor(message, pages) {
  if (message.event === "check") return ["check#hits"]
  return [
    "total#views",
    `page#${pages.has(message.path) ? message.path : "other"}`,
    `src#${message.referrer}`,
    `device#${message.device}`,
  ]
}

/**
 * @typedef {{ TableName: string, Key: { pk: { S: string }, sk: { S: string } }, UpdateExpression: string,
 *   ExpressionAttributeValues: { ":one": { N: string } }, ReturnValues: "NONE" }} UpdateInput
 */

/**
 * @param {{ tableName: string, pages: ReadonlySet<string>, update: (input: UpdateInput) => Promise<unknown>,
 *   now: () => Date, onError?: (code: string) => void }} deps
 */
export function createCounter({
  tableName,
  pages,
  update,
  now,
  onError = () => {},
}) {
  return async function handler(event) {
    if (event.requestContext.http.method !== "GET") return reply(405)
    // Stryker disable next-line StringLiteral: any text that is not a valid query is answered with 400, as "" is
    const raw = event.rawQueryString || ""
    // The function URL page shows the query string with and without a leading "?", so one is ignored.
    const checked = validateQuery(raw.startsWith("?") ? raw.slice(1) : raw)
    if (!checked.ok) return reply(400)
    const day = now().toISOString().slice(0, 10)
    const writes = sortKeysFor(checked.message, pages).map(async sk =>
      update({
        TableName: tableName,
        Key: { pk: { S: day }, sk: { S: sk } },
        UpdateExpression: "ADD n :one",
        ExpressionAttributeValues: { ":one": { N: "1" } },
        ReturnValues: "NONE",
      })
    )
    const results = await Promise.allSettled(writes)
    if (results.some(result => result.status === "rejected")) {
      onError("WRITE_FAILED")
      return reply(503)
    }
    return reply(204)
  }
}
