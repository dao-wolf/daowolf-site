// The counter's breaker. A CloudWatch alarm watches how often the counter runs; if it passes the limit, the alarm
// publishes to an SNS topic and this function switches the counter off by setting its reserved concurrency to 0. It
// stays off until Oleg turns it back on by hand, and the email says how, after checking the alarm has reset. The AWS calls are passed in (see
// breaker-index.mjs), so the logic runs in the tests without the SDK. It never logs: its errors go to AWS as errors.

// What an alarm's name may hold if it is to be pasted into a command: no space, quote, semicolon or $.
const SAFE_ALARM_NAME = /^[A-Za-z0-9._-]{1,255}$/
const NAME_PLACEHOLDER = "<CallsAlarmName from the stack's outputs>"

/** The alarm in an SNS message, or undefined if the message is anything else, including the alarm returning to OK. */
function alarmIn(text) {
  try {
    const data = JSON.parse(text)
    if (data.NewStateValue === "ALARM") return data
  } catch {
    // Not JSON, or JSON with nothing to read (null): not an alarm.
  }
  return undefined
}

/**
 * @param {{ functionName: string, alarmName: string, topicArn: string, region: string,
 *   putConcurrency: (input: object) => Promise<unknown>, publish: (input: object) => Promise<unknown> }} deps
 */
export function createBreaker({
  functionName,
  alarmName,
  topicArn,
  region,
  putConcurrency,
  publish,
}) {
  const switchOn = `aws lambda put-function-concurrency --function-name ${functionName} --reserved-concurrent-executions 1 --region ${region} --profile admin`

  return async function handler(event) {
    // Stryker disable next-line ArrayDeclaration: any one stand-in record is no alarm either, so no records is the same
    const alarms = (event.Records || []).map(record =>
      alarmIn(record.Sns?.Message)
    )
    const alarm = alarms.find(found => found !== undefined)
    if (alarm === undefined) return { switchedOff: false }
    // The alarm's name comes from the setting. If that is empty, the message's own name is used only when it is safe
    // to paste into a command; otherwise the email names the stack output to use.
    const name =
      alarmName ||
      (SAFE_ALARM_NAME.test(alarm.AlarmName)
        ? alarm.AlarmName
        : NAME_PLACEHOLDER)
    const alarmState = `aws cloudwatch describe-alarms --alarm-names ${name} --query 'MetricAlarms[0].StateValue' --output text --region ${region} --profile admin`
    const facts = `Alarm ${alarm.AlarmName} at ${alarm.StateChangeTime}: ${alarm.NewStateReason}`
    try {
      await putConcurrency({
        FunctionName: functionName,
        ReservedConcurrentExecutions: 0,
      })
    } catch (error) {
      // Tell Oleg, then fail so that AWS retries; a failed email must not hide the real error.
      await publish({
        TopicArn: topicArn,
        Subject: "FAILED to switch the visit counter off",
        Message: `${facts}\n\nThe counter ${functionName} is still on. Switch it off with:\n\naws lambda put-function-concurrency --function-name ${functionName} --reserved-concurrent-executions 0 --region ${region} --profile admin`,
      }).catch(() => undefined)
      throw error
    }
    await publish({
      TopicArn: topicArn,
      Subject: "Visit counter switched off",
      Message: `${facts}\n\nThe counter ${functionName} now has reserved concurrency 0, so it counts nothing.\n\nBefore you switch it back on, check that the alarm has returned to OK. OK means the breaker is ready to fire again. It does not mean the flood is over, because calls refused while the counter is off are not counted. An alarm that is still in ALARM does not fire its actions again, so a counter switched on at that point has no breaker:\n\n${alarmState}\n\nWhen that prints OK, switch the counter back on:\n\n${switchOn}\n\nA template deploy may also set the concurrency back to 1, which would switch it on: check the alarm first before any deploy.`,
    })
    return { switchedOff: true }
  }
}
