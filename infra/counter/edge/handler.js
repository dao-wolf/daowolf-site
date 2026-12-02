// The counter's edge check: a CloudFront Function on the viewer request. It lets through only a GET to the counter's
// path with the expected parameters for a page path, so junk never reaches the Lambda. It never logs: a function's
// logs are billed outside the CloudFront Free plan. Written in the syntax the cloudfront-js-2.0 runtime lists.
// infra/counter/build.mjs puts the shared message definition (src/lib/counterMessage.mjs) in front of this file,
// so COUNTER_PATH and validateQuery below come from there. The query is read with rawQueryString(), which the
// runtime documents as the unparsed and unaltered query string: the same text the Lambda judges, by the same function.

function badRequest() {
  return { statusCode: 400, statusDescription: "Bad Request" }
}

function handler(event) {
  const request = event.request
  if (request.method !== "GET" || request.uri !== COUNTER_PATH)
    return badRequest()
  // Stryker disable next-line StringLiteral: any text that is not a valid query is answered with 400, as "" is
  return validateQuery(request.rawQueryString() || "").ok
    ? request
    : badRequest()
}
