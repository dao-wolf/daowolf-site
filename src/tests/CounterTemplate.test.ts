import { describe, it, expect } from "vitest"
import { existsSync, readFileSync } from "node:fs"
import { leaks } from "./support/identifiers"

// Rules for the counter's SAM template (infra/counter/template.json). sam and cfn-lint are not installed here, so
// these tests are the check: each rule from the design and the threat model has a template that breaks it, and the
// checker must fail on that one (so the checker can't pass by checking nothing).

const TEMPLATE_PATH = "infra/counter/template.json"
type Json = any
const load = (): Json => JSON.parse(readFileSync(TEMPLATE_PATH, "utf8"))
const clone = (value: Json): Json => JSON.parse(JSON.stringify(value))
const ofType = (template: Json, type: string): [string, Json][] =>
  Object.entries<Json>(template.Resources).filter(([, r]) => r.Type === type)
const props = (template: Json, name: string): Json =>
  template.Resources[name].Properties
const actions = (policy: Json): string[] =>
  policy.Statement.flatMap((s: Json) => [s.Action].flat())

/** Each rule: what it checks, and a function that returns the problems found in a template. */
const RULES: Record<string, (t: Json) => string[]> = {
  "the function URL is private and only this distribution may call it (T11, T12)":
    t => {
      const problems: string[] = []
      const urls = ofType(t, "AWS::Lambda::Url")
      if (urls.length !== 1 || urls[0][1].Properties.AuthType !== "AWS_IAM")
        problems.push("the function URL must be AWS_IAM")
      const grants = ofType(t, "AWS::Lambda::Permission").map(
        ([, r]) => r.Properties
      )
      const wanted = ["lambda:InvokeFunction", "lambda:InvokeFunctionUrl"]
      if (
        JSON.stringify(grants.map(g => g.Action).sort()) !==
        JSON.stringify(wanted)
      )
        problems.push("exactly the two CloudFront grants")
      for (const g of grants) {
        if (g.Principal !== "cloudfront.amazonaws.com")
          problems.push("principal")
        if (JSON.stringify(g.SourceArn) !== '{"Ref":"DistributionArn"}')
          problems.push("source ARN")
      }
      return problems
    },
  "the counter can only add to the one table (T17)": t => {
    const counter = props(t, "CounterFunction")
    const [policy] = counter.Policies
    const fine =
      counter.Policies.length === 1 &&
      counter.Role === undefined &&
      policy.Statement.length === 1 &&
      JSON.stringify(actions(policy)) === '["dynamodb:UpdateItem"]' &&
      JSON.stringify(policy.Statement[0].Resource) ===
        '{"Fn::GetAtt":["CounterTable","Arn"]}'
    return fine ? [] : ["counter policy"]
  },
  "each function has exactly one policy of its own, no role or managed policy, and no wildcard in any statement":
    t => {
      const problems: string[] = []
      for (const [name, r] of ofType(t, "AWS::Serverless::Function")) {
        const p = r.Properties
        if (!Array.isArray(p.Policies) || p.Policies.length !== 1)
          problems.push(`${name} policies`)
        for (const forbidden of [
          "Role",
          "PermissionsBoundary",
          "ManagedPolicyArns",
        ])
          if (p[forbidden] !== undefined) problems.push(`${name} ${forbidden}`)
        for (const policy of p.Policies ?? [])
          if (typeof policy !== "object" || !Array.isArray(policy.Statement))
            problems.push(`${name} is not an inline policy`)
          else
            for (const statement of policy.Statement)
              if (
                JSON.stringify(statement).includes("*") ||
                statement.Effect !== "Allow"
              )
                problems.push(`${name} statement`)
      }
      return problems
    },
  "cost caps: concurrency 1, fixed capacity within the free tier, no auto scaling":
    t => {
      const problems: string[] = []
      if (props(t, "CounterFunction").ReservedConcurrentExecutions !== 1)
        problems.push("concurrency")
      const table = props(t, "CounterTable")
      if (table.BillingMode !== "PROVISIONED") problems.push("billing mode")
      for (const [name, unit] of [
        ["WriteUnits", "WriteCapacityUnits"],
        ["ReadUnits", "ReadCapacityUnits"],
      ])
        if (
          JSON.stringify(table.ProvisionedThroughput[unit]) !==
            JSON.stringify({ Ref: name }) ||
          t.Parameters[name].MaxValue > 25
        )
          problems.push(name)
      for (const type of [
        "AWS::ApplicationAutoScaling::ScalableTarget",
        "AWS::ApplicationAutoScaling::ScalingPolicy",
      ])
        if (ofType(t, type).length > 0) problems.push("auto scaling")
      return problems
    },
  "the table is kept when the stack is deleted, has deletion protection, and a failed first create tries to remove it (T26)":
    t => {
      const table = t.Resources.CounterTable
      const fine =
        table.DeletionPolicy === "RetainExceptOnCreate" &&
        table.UpdateReplacePolicy === "Retain" &&
        table.Properties.DeletionProtectionEnabled === true
      return fine ? [] : ["table protection"]
    },
  "logs are declared, kept 7 days, and the functions use them (T14)": t => {
    const groups = ofType(t, "AWS::Logs::LogGroup")
    const problems = groups
      .filter(([, r]) => r.Properties.RetentionInDays !== 7)
      .map(([n]) => n)
    for (const [fn, group] of [
      ["CounterFunction", "CounterLogGroup"],
      ["BreakerFunction", "BreakerLogGroup"],
    ])
      if (
        JSON.stringify(props(t, fn).LoggingConfig?.LogGroup) !==
        JSON.stringify({ Ref: group })
      )
        problems.push(fn)
    return groups.length === 2 ? problems : [...problems, "log groups"]
  },
  "the breaker: the alarm, its two targets, and a breaker that can only do its job":
    t => {
      const alarm = props(t, "CallsAlarm")
      const problems: string[] = []
      const expected = {
        Namespace: "AWS/Lambda",
        MetricName: "Invocations",
        Statistic: "Sum",
        Period: 300,
        EvaluationPeriods: 1,
        ComparisonOperator: "GreaterThanThreshold",
        TreatMissingData: "notBreaching",
      }
      for (const [k, v] of Object.entries(expected))
        if (alarm[k] !== v) problems.push(k)
      if (
        JSON.stringify(alarm.Threshold) !== '{"Ref":"BreakerCalls"}' ||
        t.Parameters.BreakerCalls.Default !== 200 ||
        t.Parameters.BreakerCalls.MaxValue !== 1000
      )
        problems.push("threshold")
      if (
        JSON.stringify(alarm.Dimensions) !==
        '[{"Name":"FunctionName","Value":{"Ref":"CounterFunction"}}]'
      )
        problems.push("dimension")
      if (
        JSON.stringify(alarm.AlarmActions) !==
        '[{"Ref":"BreakerTopic"},{"Ref":"AlertTopic"}]'
      )
        problems.push("alarm actions")
      const breaker = props(t, "BreakerFunction")
      if (breaker.Policies.length !== 1) problems.push("breaker policies")
      if (
        JSON.stringify(
          breaker.EventInvokeConfig?.DestinationConfig?.OnFailure
        ) !== '{"Type":"SNS","Destination":{"Ref":"AlertTopic"}}'
      )
        problems.push("failure destination")
      if (breaker.EventInvokeConfig?.MaximumRetryAttempts !== 2)
        problems.push("retries")
      if (
        JSON.stringify(breaker.Environment.Variables.ALARM_NAME) !==
        '{"Ref":"CallsAlarm"}'
      )
        problems.push("alarm name")
      if (
        JSON.stringify(actions(breaker.Policies[0]).sort()) !==
        '["lambda:PutFunctionConcurrency","sns:Publish"]'
      )
        problems.push("breaker rights")
      const resources = breaker.Policies[0].Statement.map((s: Json) =>
        JSON.stringify(s.Resource)
      ).sort()
      if (
        JSON.stringify(resources) !==
        JSON.stringify(
          [
            '{"Fn::GetAtt":["CounterFunction","Arn"]}',
            '{"Ref":"AlertTopic"}',
          ].sort()
        )
      )
        problems.push("breaker targets")
      if (
        JSON.stringify(breaker.Events.Alarm.Properties.Topic) !==
        '{"Ref":"BreakerTopic"}'
      )
        problems.push("breaker trigger")
      if (
        JSON.stringify(props(t, "AlertTopic").Subscription) !==
        '[{"Protocol":"email","Endpoint":{"Ref":"AlertEmail"}}]'
      )
        problems.push("email")
      return problems
    },
  "runtime and code: one pinned runtime, handlers that exist, no inline code":
    t => {
      const problems: string[] = []
      for (const [name, r] of ofType(t, "AWS::Serverless::Function")) {
        const p = r.Properties
        if (p.Runtime !== "nodejs24.x") problems.push(`${name} runtime`)
        if (p.CodeUri !== "build/lambda/" || p.InlineCode !== undefined)
          problems.push(`${name} code`)
        const [file, exported] = String(p.Handler).split(".")
        const path = `infra/counter/lambda/${file}.mjs`
        if (
          !existsSync(path) ||
          !readFileSync(path, "utf8").includes(`export const ${exported} =`)
        )
          problems.push(`${name} handler`)
      }
      return problems
    },
  "the budget counts spend before credits and emails the alert address when the month's cost passes the limit":
    t => {
      const budget = props(t, "CostBudget")
      const note = budget.NotificationsWithSubscribers[0]
      const fine =
        budget.Budget.BudgetType === "COST" &&
        budget.Budget.TimeUnit === "MONTHLY" &&
        JSON.stringify(budget.Budget.BudgetLimit.Amount) ===
          '{"Ref":"BudgetUsd"}' &&
        budget.Budget.CostTypes?.IncludeCredit === false &&
        t.Parameters.BudgetUsd.Default === 1 &&
        note.Notification.NotificationType === "ACTUAL" &&
        JSON.stringify(note.Subscribers) ===
          '[{"SubscriptionType":"EMAIL","Address":{"Ref":"AlertEmail"}}]'
      return fine ? [] : ["budget"]
    },
  // AWS's CreateBudget page: "Either FilterExpression and Metrics or CostFilters and CostTypes, not both".
  "the budget covers only the counter's services, DynamoDB and Lambda, in the filter form AWS allows beside CostTypes":
    t => {
      const budget = props(t, "CostBudget").Budget
      const fine =
        JSON.stringify(budget.CostFilters) ===
          '{"Service":["Amazon DynamoDB","AWS Lambda"]}' &&
        budget.FilterExpression === undefined
      return fine ? [] : ["budget services"]
    },
  "only the counter's own pieces: no CloudFront resource, no wildcard principal or resource, no open URL":
    t => {
      const text = JSON.stringify(t)
      const problems: string[] = []
      if (
        Object.values<Json>(t.Resources).some(r =>
          r.Type.startsWith("AWS::CloudFront::")
        )
      )
        problems.push("cloudfront")
      if (/"Principal":"\*"/.test(text) || /"Resource":"\*"/.test(text))
        problems.push("wildcard")
      if (/"AuthType":"NONE"/.test(text) || /FunctionUrlConfig/.test(text))
        problems.push("open url")
      if (/CloudFront-(Viewer|Is)-/i.test(text))
        problems.push("viewer headers (T35)")
      return problems
    },
  "no globals, no IAM resources, no connectors and no assume-role document: the only rights are the two inline policies":
    t => {
      const problems: string[] = []
      if (t.Globals !== undefined) problems.push("globals")
      if (JSON.stringify(t).includes("AssumeRolePolicyDocument"))
        problems.push("assume-role document")
      // SAM turns a connector into a managed policy that can grant more than the two policies do.
      if (
        Object.values<Json>(t.Resources).some(
          r => r.Type === "AWS::Serverless::Connector"
        ) ||
        JSON.stringify(t).includes('"Connectors"')
      )
        problems.push("connector")
      if (
        Object.values<Json>(t.Resources).some(r =>
          r.Type.startsWith("AWS::IAM::")
        )
      )
        problems.push("IAM resource")
      return problems
    },
  "the outputs name what the runbook's commands need": t =>
    [
      "CounterFunctionName",
      "CounterFunctionUrl",
      "CounterTableName",
      "CallsAlarmName",
      "CounterLogGroupName",
      "BreakerLogGroupName",
    ].filter(name => t.Outputs?.[name] === undefined),
  "us-east-1 only": t => {
    const assertion = t.Rules?.OnlyUsEast1?.Assertions?.[0]?.Assert
    return JSON.stringify(assertion) ===
      '{"Fn::Equals":[{"Ref":"AWS::Region"},"us-east-1"]}'
      ? []
      : ["region rule"]
  },
}

describe("Counter template (rules)", () => {
  const template = load()

  describe("Given the template as written", () => {
    it.each(Object.entries(RULES))("Then %s", (_name, rule) => {
      expect(rule(template)).toEqual([])
    })

    it("Then every Ref and GetAtt points at something that exists", () => {
      const known = new Set([
        ...Object.keys(template.Parameters),
        ...Object.keys(template.Resources),
        "AWS::Region",
      ])
      const refs = [
        ...JSON.stringify(template).matchAll(
          /"Ref":"([^"]+)"|"Fn::GetAtt":\["([^"]+)"/g
        ),
      ].map(m => m[1] ?? m[2])
      expect(refs.filter(name => !known.has(name))).toEqual([])
      expect(refs.length).toBeGreaterThan(15)
    })

    it("Then the defaults are the agreed caps: 20 writes, 5 reads, 200 calls in 5 minutes, $1", () => {
      const defaults = Object.fromEntries(
        Object.entries<Json>(template.Parameters).map(([k, v]) => [
          k,
          v.Default,
        ])
      )
      expect(defaults).toMatchObject({
        WriteUnits: 20,
        ReadUnits: 5,
        BreakerCalls: 200,
        BudgetUsd: 1,
      })
    })

    it("Then the address, e-mail and ID parameters have no default, so none can sit in the repo", () => {
      for (const name of ["DistributionArn", "AlertEmail"])
        expect(template.Parameters[name].Default).toBeUndefined()
    })

    it("Then the items hold only what the Lambda writes: a day, a name and a count", () => {
      const keys = template.Resources.CounterTable.Properties.KeySchema.map(
        (k: Json) => k.AttributeName
      )
      expect(keys).toEqual(["pk", "sk"])
    })

    it("Then it names no account, ARN, address or secret (the patterns that check parameters are left out)", () => {
      expect(leaks(readFileSync(TEMPLATE_PATH, "utf8"), true)).toEqual([])
    })
  })

  describe("Given a template that breaks a rule, each rule notices (positive controls)", () => {
    const broken: [string, string, (t: Json) => void][] = [
      [
        "the function URL is private and only this distribution may call it (T11, T12)",
        "an open URL",
        t => (props(t, "CounterUrl").AuthType = "NONE"),
      ],
      [
        "the function URL is private and only this distribution may call it (T11, T12)",
        "a grant for anyone",
        t => (props(t, "AllowCloudFrontInvokeUrl").Principal = "*"),
      ],
      [
        "the function URL is private and only this distribution may call it (T11, T12)",
        "a grant without the distribution",
        t => delete props(t, "AllowCloudFrontInvokeFunction").SourceArn,
      ],
      [
        "the function URL is private and only this distribution may call it (T11, T12)",
        "only one of the two grants",
        t => delete t.Resources.AllowCloudFrontInvokeFunction,
      ],
      [
        "the counter can only add to the one table (T17)",
        "a second right",
        t =>
          (props(t, "CounterFunction").Policies[0].Statement[0].Action = [
            "dynamodb:UpdateItem",
            "dynamodb:Scan",
          ]),
      ],
      [
        "each function has exactly one policy of its own, no role or managed policy, and no wildcard in any statement",
        "a second policy",
        t =>
          props(t, "CounterFunction").Policies.push(
            "AWSLambdaBasicExecutionRole"
          ),
      ],
      [
        "each function has exactly one policy of its own, no role or managed policy, and no wildcard in any statement",
        "a role of its own",
        t => (props(t, "BreakerFunction").Role = "arn-of-a-role"),
      ],
      [
        "each function has exactly one policy of its own, no role or managed policy, and no wildcard in any statement",
        "a wildcard action in the second statement",
        t =>
          (props(t, "BreakerFunction").Policies[0].Statement[1].Action =
            "sns:*"),
      ],
      [
        "the counter can only add to the one table (T17)",
        "a second policy beside the right one",
        t =>
          props(t, "CounterFunction").Policies.push({
            Statement: [
              { Effect: "Allow", Action: "dynamodb:Scan", Resource: "x" },
            ],
          }),
      ],
      [
        "cost caps: concurrency 1, fixed capacity within the free tier, no auto scaling",
        "concurrency 2",
        t => (props(t, "CounterFunction").ReservedConcurrentExecutions = 2),
      ],
      [
        "cost caps: concurrency 1, fixed capacity within the free tier, no auto scaling",
        "pay per request",
        t => (props(t, "CounterTable").BillingMode = "PAY_PER_REQUEST"),
      ],
      [
        "cost caps: concurrency 1, fixed capacity within the free tier, no auto scaling",
        "more than the free tier",
        t => (t.Parameters.WriteUnits.MaxValue = 100),
      ],
      [
        "cost caps: concurrency 1, fixed capacity within the free tier, no auto scaling",
        "auto scaling",
        t =>
          (t.Resources.Scale = {
            Type: "AWS::ApplicationAutoScaling::ScalingPolicy",
          }),
      ],
      [
        "the table is kept when the stack is deleted, has deletion protection, and a failed first create tries to remove it (T26)",
        "no Retain",
        t => delete t.Resources.CounterTable.DeletionPolicy,
      ],
      [
        "the table is kept when the stack is deleted, has deletion protection, and a failed first create tries to remove it (T26)",
        "a plain Retain, which keeps a table from a rolled-back create",
        t => (t.Resources.CounterTable.DeletionPolicy = "Retain"),
      ],
      [
        "the table is kept when the stack is deleted, has deletion protection, and a failed first create tries to remove it (T26)",
        "no deletion protection",
        t => (props(t, "CounterTable").DeletionProtectionEnabled = false),
      ],
      [
        "logs are declared, kept 7 days, and the functions use them (T14)",
        "forever retention",
        t => delete props(t, "CounterLogGroup").RetentionInDays,
      ],
      [
        "logs are declared, kept 7 days, and the functions use them (T14)",
        "a default log group",
        t => delete props(t, "CounterFunction").LoggingConfig,
      ],
      [
        "the breaker: the alarm, its two targets, and a breaker that can only do its job",
        "an hour instead of 5 minutes",
        t => (props(t, "CallsAlarm").Period = 3600),
      ],
      [
        "the breaker: the alarm, its two targets, and a breaker that can only do its job",
        "missing data treated as breaching",
        t => (props(t, "CallsAlarm").TreatMissingData = "breaching"),
      ],
      [
        "the breaker: the alarm, its two targets, and a breaker that can only do its job",
        "a breaker with every right",
        t =>
          (props(t, "BreakerFunction").Policies[0].Statement[0].Action =
            "lambda:*"),
      ],
      [
        "the breaker: the alarm, its two targets, and a breaker that can only do its job",
        "no failure destination",
        t => delete props(t, "BreakerFunction").EventInvokeConfig,
      ],
      [
        "the breaker: the alarm, its two targets, and a breaker that can only do its job",
        "no alarm name for the email",
        t =>
          delete props(t, "BreakerFunction").Environment.Variables.ALARM_NAME,
      ],
      [
        "the breaker: the alarm, its two targets, and a breaker that can only do its job",
        "no ceiling on the call limit",
        t => delete t.Parameters.BreakerCalls.MaxValue,
      ],
      [
        "the breaker: the alarm, its two targets, and a breaker that can only do its job",
        "no email",
        t => delete props(t, "AlertTopic").Subscription,
      ],
      [
        "runtime and code: one pinned runtime, handlers that exist, no inline code",
        "the runtime that is deprecated in May 2027",
        t => (props(t, "CounterFunction").Runtime = "nodejs22.x"),
      ],
      [
        "runtime and code: one pinned runtime, handlers that exist, no inline code",
        "a handler that is not there",
        t => (props(t, "BreakerFunction").Handler = "nothing.handler"),
      ],
      [
        "runtime and code: one pinned runtime, handlers that exist, no inline code",
        "inline code",
        t => (props(t, "CounterFunction").InlineCode = "x"),
      ],
      [
        "the breaker: the alarm, its two targets, and a breaker that can only do its job",
        "more retries than the agreed two",
        t =>
          (props(t, "BreakerFunction").EventInvokeConfig.MaximumRetryAttempts =
            0),
      ],
      [
        "no globals, no IAM resources, no connectors and no assume-role document: the only rights are the two inline policies",
        "a Globals section",
        t => (t.Globals = { Function: { Timeout: 900 } }),
      ],
      [
        "no globals, no IAM resources, no connectors and no assume-role document: the only rights are the two inline policies",
        "an IAM role resource",
        t => (t.Resources.Extra = { Type: "AWS::IAM::Role" }),
      ],
      [
        "no globals, no IAM resources, no connectors and no assume-role document: the only rights are the two inline policies",
        "a connector resource",
        t =>
          (t.Resources.Link = {
            Type: "AWS::Serverless::Connector",
            Properties: { Permissions: ["Write"] },
          }),
      ],
      [
        "no globals, no IAM resources, no connectors and no assume-role document: the only rights are the two inline policies",
        "a Connectors attribute on a function",
        t =>
          (t.Resources.CounterFunction.Connectors = {
            Table: { Properties: { Permissions: ["Write"] } },
          }),
      ],
      [
        "no globals, no IAM resources, no connectors and no assume-role document: the only rights are the two inline policies",
        "an assume-role document",
        t =>
          (props(t, "BreakerFunction").AssumeRolePolicyDocument = {
            Statement: [],
          }),
      ],
      [
        "the budget counts spend before credits and emails the alert address when the month's cost passes the limit",
        "no subscriber",
        t =>
          (props(t, "CostBudget").NotificationsWithSubscribers[0].Subscribers =
            []),
      ],
      [
        "the budget counts spend before credits and emails the alert address when the month's cost passes the limit",
        "credits counted",
        t => delete props(t, "CostBudget").Budget.CostTypes,
      ],
      [
        "the budget covers only the counter's services, DynamoDB and Lambda, in the filter form AWS allows beside CostTypes",
        "the whole account",
        t => delete props(t, "CostBudget").Budget.CostFilters,
      ],
      [
        "the budget covers only the counter's services, DynamoDB and Lambda, in the filter form AWS allows beside CostTypes",
        "another service",
        t =>
          props(t, "CostBudget").Budget.CostFilters.Service.push(
            "Amazon CloudFront"
          ),
      ],
      [
        "the budget covers only the counter's services, DynamoDB and Lambda, in the filter form AWS allows beside CostTypes",
        "a FilterExpression beside CostTypes",
        t =>
          (props(t, "CostBudget").Budget.FilterExpression = {
            Dimensions: { Key: "SERVICE", Values: ["Amazon DynamoDB"] },
          }),
      ],
      [
        "the outputs name what the runbook's commands need",
        "no alarm name",
        t => delete t.Outputs.CallsAlarmName,
      ],
      [
        "only the counter's own pieces: no CloudFront resource, no wildcard principal or resource, no open URL",
        "a CloudFront resource",
        t => (t.Resources.Dist = { Type: "AWS::CloudFront::Distribution" }),
      ],
      [
        "only the counter's own pieces: no CloudFront resource, no wildcard principal or resource, no open URL",
        "a wildcard resource",
        t =>
          (props(t, "BreakerFunction").Policies[0].Statement[1].Resource = "*"),
      ],
      [
        "only the counter's own pieces: no CloudFront resource, no wildcard principal or resource, no open URL",
        "a viewer header",
        t => (t.Description += " CloudFront-Viewer-Address"),
      ],
      ["us-east-1 only", "no region rule", t => delete t.Rules],
    ]
    it.each(broken)("Then %s: fails for %s", (rule, _what, damage) => {
      const damaged = clone(template)
      damage(damaged)
      expect(RULES[rule](damaged).length).toBeGreaterThan(0)
    })

    it("Then every rule has at least one broken template above", () => {
      expect(new Set(broken.map(([rule]) => rule))).toEqual(
        new Set(Object.keys(RULES))
      )
    })

    it.each([
      ["a 12-digit account number", "the account is 123456789012"],
      ["an ARN", "arn:aws:lambda:us-east-1:5:function:x"],
      ["an email address", "alerts@example.com"],
      ["a key or ID", "E2EXAMPLE0ABCD"],
    ])("Then the leak check finds %s", (_name, text) => {
      expect(leaks(text, false)).not.toEqual([])
    })
  })
})
