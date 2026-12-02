// Runs the built edge function the way CloudFront does: as one script, in strict mode, in a context with nothing in
// it but the language's own built-ins, so a call to console, require or process throws. Node's built-ins include
// some that cloudfront-js-2.0 does not list. CounterEdge.test.ts bans a few by name (Array.from, flatMap,
// Object.fromEntries), but that list is not complete: Array["from"], .flat() and .at() pass it. Card C's
// test-function run is the real check.

import { createContext, runInContext } from "node:vm"
import { edgeSource } from "../../../infra/counter/build.mjs"
// The edge handler is read as text and run in a sandbox, so nothing would link it to its tests. Stryker runs only
// the tests that import a mutated file (its `vitest.related` setting), so import it here, for that link alone.
import "../../../infra/counter/edge/handler.js"

export interface EdgeEvent {
  request: {
    method: string
    uri: string
    rawQueryString: () => string | undefined
  }
}

export interface EdgeResponse {
  statusCode?: number
  statusDescription?: string
  method?: string
}

/**
 * A viewer-request event. `rawQuery` is what CloudFront's rawQueryString() returns: the text after the "?", an empty
 * string for a bare "?", and undefined when the address has no query string at all.
 */
export function edgeEvent(
  method: string,
  rawQuery: string | undefined,
  uri = "/e"
): EdgeEvent {
  return { request: { method, uri, rawQueryString: () => rawQuery } }
}

function sandbox(source: string) {
  // Under Stryker the instrumented code looks for its switchboard on the global object, so the context is given it.
  const stryker = (globalThis as { __stryker__?: unknown }).__stryker__
  const context = createContext(
    stryker === undefined ? {} : { __stryker__: stryker }
  )
  runInContext(`"use strict";\n${source}`, context)
  return context
}

/** The edge function, loaded from the built source. Its result is returned as plain JSON data. */
export function loadEdge(source: string = edgeSource()) {
  const context = sandbox(source)
  const handler = runInContext("handler", context) as (e: unknown) => unknown
  return (event: unknown): EdgeResponse =>
    JSON.parse(JSON.stringify(handler(event)))
}

/** The value of one expression run inside the built source's context, as plain JSON data. */
export function inBundle(expression: string, source: string = edgeSource()) {
  return JSON.parse(JSON.stringify(runInContext(expression, sandbox(source))))
}

/** True when the edge function lets the request through. */
export const edgeAccepts = (
  edge: ReturnType<typeof loadEdge>,
  method: string,
  rawQuery: string | undefined,
  uri = "/e"
): boolean => edge(edgeEvent(method, rawQuery, uri)).statusCode === undefined
