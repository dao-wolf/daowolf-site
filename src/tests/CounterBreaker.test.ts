import { describe, it, expect } from "vitest"
import { createBreaker } from "../../infra/counter/lambda/breaker.mjs"

// The breaker: when the CloudWatch alarm on the counter's calls fires, it sets the counter's reserved concurrency to
// 0 (the counter is then off until Oleg turns it back on by hand) and emails him. The names below are stand-ins.

const alarm = (state: string, extra: object = {}) => ({
  AlarmName: "counter-calls-high",
  NewStateValue: state,
  NewStateReason:
    "Threshold Crossed: 1 datapoint [250.0] was greater than 200.0",
  StateChangeTime: "2026-11-21T12:00:00.000+0000",
  ...extra,
})
const snsEvent = (...messages: string[]) => ({
  Records: messages.map(Message => ({ Sns: { Message } })),
})

function setup(
  options: {
    failSwitchOff?: boolean
    failNotify?: boolean
    alarmName?: string
  } = {}
) {
  const calls: [string, unknown][] = []
  const handler = createBreaker({
    functionName: "the-counter",
    alarmName: options.alarmName ?? "the-alarm",
    topicArn: "the-alert-topic",
    region: "the-region",
    putConcurrency: async input => {
      calls.push(["putConcurrency", input])
      if (options.failSwitchOff) throw new Error("denied")
    },
    publish: async input => {
      calls.push(["publish", input])
      if (options.failNotify) throw new Error("no topic")
    },
  })
  return { calls, handler }
}

describe("Counter breaker (unit)", () => {
  describe("Given the alarm has fired", () => {
    it("Then it sets the counter's concurrency to exactly 0, and only then sends the email", async () => {
      const { calls, handler } = setup()
      await handler(snsEvent(JSON.stringify(alarm("ALARM"))))
      expect(calls.map(([name]) => name)).toEqual(["putConcurrency", "publish"])
      expect(calls[0][1]).toEqual({
        FunctionName: "the-counter",
        ReservedConcurrentExecutions: 0,
      })
    })

    it("Then the email says what happened and gives the command that switches the counter back on", async () => {
      const { calls, handler } = setup()
      await handler(snsEvent(JSON.stringify(alarm("ALARM"))))
      const email = calls[1][1] as {
        TopicArn: string
        Subject: string
        Message: string
      }
      expect(email.TopicArn).toBe("the-alert-topic")
      expect(email.Subject).toContain("switched off")
      expect(email.Subject.length).toBeLessThanOrEqual(100)
      expect(email.Message).toContain("2026-11-21T12:00:00.000+0000")
      expect(email.Message).toContain("Threshold Crossed")
      expect(email.Message).toContain(
        "aws lambda put-function-concurrency --function-name the-counter --reserved-concurrent-executions 1 --region the-region --profile admin"
      )
    })

    it("Then the email says to check the alarm is back to OK first, and gives the command, before the one that switches on", async () => {
      const { calls, handler } = setup()
      await handler(snsEvent(JSON.stringify(alarm("ALARM"))))
      const { Message } = calls[1][1] as { Message: string }
      const check =
        "aws cloudwatch describe-alarms --alarm-names the-alarm --query 'MetricAlarms[0].StateValue' --output text --region the-region --profile admin"
      expect(Message).toContain(check)
      expect(Message).toContain("When that prints OK")
      expect(Message).toContain("does not fire its actions again")
      expect(Message.indexOf(check)).toBeLessThan(
        Message.indexOf("--reserved-concurrent-executions 1")
      )
    })

    it("Then it says OK only means the breaker is ready again, not that the flood is over", async () => {
      const { calls, handler } = setup()
      await handler(snsEvent(JSON.stringify(alarm("ALARM"))))
      const { Message } = calls[1][1] as { Message: string }
      expect(Message).toContain("OK means the breaker is ready to fire again")
      expect(Message).toContain("does not mean the flood is over")
      expect(Message).not.toContain("a few minutes")
    })

    it("Then an empty alarm-name setting falls back to the name in the alarm message, never a broken command", async () => {
      const { calls, handler } = setup({ alarmName: "" })
      await handler(snsEvent(JSON.stringify(alarm("ALARM"))))
      const { Message } = calls[1][1] as { Message: string }
      expect(Message).toContain("--alarm-names counter-calls-high --query")
      expect(Message).not.toContain("--alarm-names  ")
    })

    it.each([
      ["a command substitution", "$(id)"],
      ["a second command", "x; rm -rf /"],
      ["a space", "two words"],
      ["a quote", "it's"],
      ["a backtick", "`id`"],
      ["an empty name", ""],
      ["a name that is too long", "a".repeat(256)],
    ])(
      "Then with no setting, %s in the message's name is never put in the command",
      async (_what, name) => {
        const { calls, handler } = setup({ alarmName: "" })
        await handler(
          snsEvent(JSON.stringify(alarm("ALARM", { AlarmName: name })))
        )
        const { Message } = calls[1][1] as { Message: string }
        expect(Message).toContain(
          "--alarm-names <CallsAlarmName from the stack's outputs> --query"
        )
        const command = Message.split("\n").find(line =>
          line.startsWith("aws cloudwatch describe-alarms")
        )
        expect(command).not.toContain(name === "" ? "xx not empty" : name)
      }
    )

    it("Then with no setting, a safe name up to 255 characters is used, and no more", async () => {
      for (const [name, used] of [
        ["a".repeat(255), true],
        ["a".repeat(256), false],
        ["Counter.Calls_high-1", true],
      ] as const) {
        const { calls, handler } = setup({ alarmName: "" })
        await handler(
          snsEvent(JSON.stringify(alarm("ALARM", { AlarmName: name })))
        )
        const { Message } = calls[1][1] as { Message: string }
        expect(Message.includes(`--alarm-names ${name} --query`), name).toBe(
          used
        )
      }
    })

    it("Then the setting wins over the name in the message", async () => {
      const { calls, handler } = setup()
      await handler(snsEvent(JSON.stringify(alarm("ALARM"))))
      const { Message } = calls[1][1] as { Message: string }
      expect(Message).toContain("--alarm-names the-alarm --query")
      expect(Message).not.toContain("--alarm-names counter-calls-high")
    })

    it("Then the email claims nothing it has not checked about a later deploy", async () => {
      const { calls, handler } = setup()
      await handler(snsEvent(JSON.stringify(alarm("ALARM"))))
      const { Message } = calls[1][1] as { Message: string }
      expect(Message).toContain("A template deploy may also set")
      expect(Message).not.toContain("deploy sets the concurrency")
    })

    it("Then two alarm messages in one call switch it off once", async () => {
      const { calls, handler } = setup()
      const message = JSON.stringify(alarm("ALARM"))
      expect(await handler(snsEvent(message, message))).toEqual({
        switchedOff: true,
      })
      expect(calls.filter(([name]) => name === "putConcurrency")).toHaveLength(
        1
      )
    })
  })

  describe("Given a message that is not an alarm", () => {
    it.each([
      ["a return to OK", JSON.stringify(alarm("OK"))],
      ["not enough data", JSON.stringify(alarm("INSUFFICIENT_DATA"))],
      ["text that is not JSON", "not json"],
      ["JSON that is not an object", "42"],
      ["JSON null", "null"],
      ["JSON with no state", JSON.stringify({ AlarmName: "x" })],
      ["a lower-case state", JSON.stringify(alarm("alarm"))],
    ])("Then %s changes nothing and sends nothing", async (_name, message) => {
      const { calls, handler } = setup()
      expect(await handler(snsEvent(message))).toEqual({ switchedOff: false })
      expect(calls).toEqual([])
    })

    it("Then an event with no records changes nothing", async () => {
      const { calls, handler } = setup()
      expect(await handler({})).toEqual({ switchedOff: false })
      expect(calls).toEqual([])
    })

    it("Then a record with no SNS message changes nothing", async () => {
      const { calls, handler } = setup()
      expect(await handler({ Records: [{}] })).toEqual({ switchedOff: false })
      expect(calls).toEqual([])
    })

    it("Then an alarm after a bad message in the same call still switches it off", async () => {
      const { calls, handler } = setup()
      await handler(snsEvent("not json", JSON.stringify(alarm("ALARM"))))
      expect(calls).toHaveLength(2)
    })
  })

  describe("Given the switch-off fails", () => {
    it("Then it still emails Oleg, saying so, and then fails so that AWS tries again", async () => {
      const { calls, handler } = setup({ failSwitchOff: true })
      await expect(
        handler(snsEvent(JSON.stringify(alarm("ALARM"))))
      ).rejects.toThrow("denied")
      expect(calls.map(([name]) => name)).toEqual(["putConcurrency", "publish"])
      const email = calls[1][1] as { Subject: string; Message: string }
      expect(email.Subject).toContain("FAILED")
      expect(email.Message).toContain("is still on")
      expect(email.Message).toContain(
        "--function-name the-counter --reserved-concurrent-executions 0 --region the-region"
      )
      expect(email.Message).toContain("Threshold Crossed")
    })

    it("Then a failing email as well still fails the call, with the switch-off's error first", async () => {
      const { handler } = setup({ failSwitchOff: true, failNotify: true })
      await expect(
        handler(snsEvent(JSON.stringify(alarm("ALARM"))))
      ).rejects.toThrow("denied")
    })
  })

  describe("Given the email fails after the switch-off worked", () => {
    it("Then the call fails so that AWS tries again, which is safe to repeat", async () => {
      const { calls, handler } = setup({ failNotify: true })
      await expect(
        handler(snsEvent(JSON.stringify(alarm("ALARM"))))
      ).rejects.toThrow("no topic")
      expect(calls[0][0]).toBe("putConcurrency")
    })
  })
})
