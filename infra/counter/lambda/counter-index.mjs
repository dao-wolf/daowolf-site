// The counter's entry point: connects counter.mjs to the table and to the list of the site's pages that the build
// writes beside it (pages.json, from the sitemap). The client comes with the Lambda runtime. Everything that can go
// wrong is in counter.mjs, which the tests cover; this file only passes the call through. The one thing it prints is
// a fixed error code, never any part of the request.

import { readFileSync } from "node:fs"
import { DynamoDBClient, UpdateItemCommand } from "@aws-sdk/client-dynamodb"
import { createCounter } from "./counter.mjs"

// One attempt: the function has one slot, and a retry would hold it past the timeout. A lost count costs less.
const client = new DynamoDBClient({ maxAttempts: 1 })
const pages = new Set(
  JSON.parse(readFileSync(new URL("./pages.json", import.meta.url), "utf8"))
)

export const handler = createCounter({
  tableName: process.env.TABLE_NAME ?? "",
  pages,
  update: input => client.send(new UpdateItemCommand(input)),
  now: () => new Date(),
  onError: code => console.error(code),
})
