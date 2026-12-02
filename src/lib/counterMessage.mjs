// The visit counter's message: one definition, used by the browser script, the CloudFront Function at the edge and
// the counter Lambda, so none of them can change the message alone (design test 8). It is plain JavaScript with no
// imports, because the edge function is built by joining this file to its handler (infra/counter/build.mjs), and
// that runtime takes one script. Use only syntax the CloudFront Functions runtime lists (see CounterEdge.test.ts).
//
// The message is a GET query string: t (event), p (page path), d (device), r (the referrer's site name, optional).
// Nothing in it is decoded, with one exception: the path's slashes travel as %2F, because a Lambda function URL's
// documented query characters do not include "/". A raw slash is accepted too, in case something on the way turns
// %2F back into one. Any other percent sign is refused: a valid value holds only letters, digits, dots, hyphens
// and slashes, so every other escape is one the sender had no reason to use.

/** The path CloudFront serves the counter on. */
export const COUNTER_PATH = "/e"

/** `view` is a page view. `check` is a tagged hit for the live checks: it is counted apart and never as a view. */
export const EVENTS = ["view", "check"]
export const DEVICES = ["mobile", "tablet", "desktop"]
export const PARAMS = ["t", "p", "r", "d"]

/** The longest query string accepted, in characters. */
export const MAX_QUERY_LENGTH = 512
export const MAX_SLUG_LENGTH = 80
export const MAX_REFERRER_LENGTH = 100

export const FIXED_PATHS = [
  "/",
  "/blog/",
  "/initiative-playbook/",
  "/job-tracker/",
  "/privacy/",
  "/projects/",
  "/services/",
]

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const SLUG_PAGE = /^\/(?:blog|blog\/category|projects)\/([^/]+)\/$/
const HOST = /^[a-z0-9.-]+$/

// Referrer sites by name. Anything else is counted as "other", so a company's own address never becomes a key.
const REFERRERS = [
  ["google", /(^|\.)google\.(com(\.[a-z]{2})?|co\.[a-z]{2}|[a-z]{2})$/],
  ["bing", /(^|\.)bing\.com$/],
  ["duckduckgo", /(^|\.)duckduckgo\.com$/],
  ["ecosia", /(^|\.)ecosia\.org$/],
  ["yahoo", /(^|\.)yahoo\.com$/],
  ["linkedin", /(^|\.)(linkedin\.com|lnkd\.in)$/],
  ["github", /(^|\.)github\.com$/],
  ["x", /(^|\.)(x\.com|twitter\.com|t\.co)$/],
  ["facebook", /(^|\.)(facebook\.com|fb\.com|fb\.me)$/],
  ["reddit", /(^|\.)reddit\.com$/],
  ["hackernews", /^news\.ycombinator\.com$/],
  ["youtube", /(^|\.)(youtube\.com|youtu\.be)$/],
  ["bluesky", /(^|\.)bsky\.app$/],
]

function isSlug(text) {
  return text.length <= MAX_SLUG_LENGTH && SLUG.test(text)
}

/**
 * True for a well-formed page path: a fixed page, or a blog post, blog category or project by a well-formed slug.
 * It cannot say the page exists. The counter Lambda counts a path under its own key only when it is on the list of
 * pages built from the sitemap, and every other well-formed path under one shared key.
 */
export function isPagePath(path) {
  if (FIXED_PATHS.indexOf(path) >= 0) return true
  const match = SLUG_PAGE.exec(path)
  return match !== null && isSlug(match[1])
}

/** The name counted for a referrer's host name: "direct" for none, a listed site's name, or "other". */
export function referrerName(host) {
  if (host === "") return "direct"
  if (host.length > MAX_REFERRER_LENGTH || !HOST.test(host)) return "other"
  for (let i = 0; i < REFERRERS.length; i++)
    if (REFERRERS[i][1].test(host)) return REFERRERS[i][0]
  return "other"
}

/** A raw query string as [key, value] pairs, with nothing decoded. */
export function parseQuery(raw) {
  if (raw === "") return []
  return raw.split("&").map(part => {
    const at = part.indexOf("=")
    return at < 0 ? [part, ""] : [part.slice(0, at), part.slice(at + 1)]
  })
}

function reject(reason) {
  return { ok: false, reason: reason }
}

/**
 * Judges a request's pairs. Returns { ok: true, message } or { ok: false, reason }, where the reason is one of
 * "size", "key", "missing", "event", "device" or "path": a fixed word, never part of the input.
 */
export function validatePairs(pairs) {
  let size = pairs.length - 1
  const found = {}
  for (let i = 0; i < pairs.length; i++) {
    const key = pairs[i][0]
    size += key.length + pairs[i][1].length + 1
    if (PARAMS.indexOf(key) < 0 || found[key] !== undefined)
      return reject("key")
    found[key] = pairs[i][1]
  }
  if (size > MAX_QUERY_LENGTH) return reject("size")
  if (found.t === undefined || found.p === undefined || found.d === undefined)
    return reject("missing")
  if (EVENTS.indexOf(found.t) < 0) return reject("event")
  if (DEVICES.indexOf(found.d) < 0) return reject("device")
  const path = found.p.replace(/%2F/g, "/")
  if (!isPagePath(path)) return reject("path")
  return {
    ok: true,
    message: {
      event: found.t,
      path: path,
      referrer: referrerName(found.r || ""),
      device: found.d,
    },
  }
}

/** Judges a raw query string, as the Lambda receives it. */
export function validateQuery(raw) {
  return validatePairs(parseQuery(raw))
}

/**
 * The query string for a message, as the browser script builds it. `referrer` is the referrer's host name, or "".
 * Each slash in the path goes as %2F, the one escape the validator accepts, so a normal page needs no other.
 */
export function buildCounterQuery(message) {
  let query = "t=" + message.event
  query += "&p=" + encodeURIComponent(message.path)
  if (message.referrer !== "")
    query += "&r=" + encodeURIComponent(message.referrer)
  return query + "&d=" + message.device
}

/** The address the browser script requests. */
export function counterUrl(message) {
  return COUNTER_PATH + "?" + buildCounterQuery(message)
}
