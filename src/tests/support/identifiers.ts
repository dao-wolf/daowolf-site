// The shapes of values that must never be committed: an AWS account number, an ARN, an access key, a CloudFront
// distribution ID, an email address. One list of rules, used by the counter template's own leak check
// (CounterTemplate.test.ts) and by the check over every tracked file (NoRealIdentifiers.test.ts), so a rule is
// written once.

export interface Found {
  /** The wording the counter template's leak check reports. */
  kind: string
  value: string
}

const RULES: { kind: string; pattern: RegExp }[] = [
  { kind: "a 12-digit number", pattern: /\b\d{12}\b/g },
  {
    kind: "an ARN",
    pattern: /arn:aws[a-z-]*:[a-z0-9-]*:[a-z0-9-]*:[^\s"<>$]/gi,
  },
  {
    kind: "an email address",
    pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/g,
  },
  {
    kind: "a key or ID",
    // aws_sec(?:ret) matches the same text without this line matching itself.
    pattern: /AKIA[0-9A-Z]{12,}|aws_sec(?:ret)|\bE[0-9A-Z]{12,13}\b/g,
  },
]

/** Every value in the text that has one of the shapes. `AllowedPattern` lines are patterns, not values. */
export function identifiersIn(text: string, withoutPatterns = false): Found[] {
  const body = withoutPatterns
    ? text.replace(/"AllowedPattern": "[^"]*"/g, "")
    : text
  return RULES.flatMap(({ kind, pattern }) =>
    [...body.matchAll(pattern)].map(match => ({ kind, value: match[0] }))
  )
}

/** The kinds found, each once, in the rules' order. */
export function leaks(text: string, withoutPatterns: boolean): string[] {
  const kinds = new Set(identifiersIn(text, withoutPatterns).map(f => f.kind))
  return RULES.map(rule => rule.kind).filter(kind => kinds.has(kind))
}

/**
 * The made-up values the repository's tests and docs may contain. Anything else with one of the shapes fails
 * NoRealIdentifiers.test.ts: add a value here only when it is invented (a documentation example), never a real
 * one, because this file is public.
 */
export const MADE_UP = new Set([
  "123456789012",
  "arn:aws:lambda:us-east-1:5",
  "E2EXAMPLE0ABCD",
  "alerts@example.com",
  "a@b.test",
  "git@github.com",
])

/** The values in the text that have a shape and are not on the made-up list. */
export function unlisted(text: string): Found[] {
  return identifiersIn(text, true).filter(f => !MADE_UP.has(f.value))
}
