// The requests that both validators must judge alike (design test 8). The edge test and the Lambda test read
// these same lists, so one side can't be tested against easier cases than the other.

import {
  DEVICES,
  EVENTS,
  FIXED_PATHS,
  buildCounterQuery,
  MAX_QUERY_LENGTH,
} from "../../lib/counterMessage.mjs"

export const GOOD_REFERRERS = [
  "",
  "www.google.com",
  "lnkd.in",
  "acme-corp.greenhouse.io",
]
export const GOOD_PATHS = [
  ...FIXED_PATHS,
  "/blog/a-post/",
  "/blog/category/ai-and-me/",
  "/projects/aptitude-training/",
]
/** Forms the builder never makes but the validators accept: a raw slash, alone or beside an escaped one. */
export const RAW_SLASH_QUERIES = [
  "t=view&p=/&d=mobile",
  "t=view&p=/blog/x/&r=github.com&d=desktop",
  "t=check&p=/blog%2Fx/&d=tablet",
]

/** Requests built with the script's own builder: every event, device and page, with a spread of referrers. */
export function goodQueries(): string[] {
  return [
    ...EVENTS.flatMap(event =>
      DEVICES.flatMap(device =>
        GOOD_REFERRERS.flatMap(referrer =>
          GOOD_PATHS.map(path =>
            buildCounterQuery({ event, path, referrer, device })
          )
        )
      )
    ),
    ...RAW_SLASH_QUERIES,
  ]
}

/** One of each kind of bad request. */
export const BAD_QUERIES: string[] = [
  "",
  "t=view&p=/&d=mobile&x=1",
  "t=view&p=/&d=mobile&d=tablet",
  "p=/&d=mobile",
  "t=view&d=mobile",
  "t=view&p=/",
  "t=evil&p=/&d=mobile",
  "t=view&p=/&d=watch",
  "t=view&p=/not-a-page&d=mobile",
  "t=view&p=/blog/x?y=1&d=mobile",
  "t=view&p=/blog/x&d=mobile",
  "t=view&p=//evil.com/&d=mobile",
  "t=view&p=%2fblog%2f&d=mobile",
  "t=view&p=%252Fblog%252F&d=mobile",
  "t=view&p=%2F%2Fevil.com%2F&d=mobile",
  "t=view&p=%2Fblog%2Fx%2F%00&d=mobile",
  "t=view&p=/&d=mobile&flag",
  "t=view&&p=/&d=mobile",
  `t=view&p=/&d=mobile&r=${"a".repeat(MAX_QUERY_LENGTH)}`,
]
