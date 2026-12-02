// The breaker's entry point: connects breaker.mjs to AWS. The clients come with the Lambda runtime. Everything
// that can go wrong is in breaker.mjs, which the tests cover; this file only passes the calls through.

import {
  LambdaClient,
  PutFunctionConcurrencyCommand,
} from "@aws-sdk/client-lambda"
import { PublishCommand, SNSClient } from "@aws-sdk/client-sns"
import { createBreaker } from "./breaker.mjs"

const lambda = new LambdaClient({})
const sns = new SNSClient({})

export const handler = createBreaker({
  functionName: process.env.COUNTER_FUNCTION_NAME ?? "",
  alarmName: process.env.ALARM_NAME ?? "",
  topicArn: process.env.ALERT_TOPIC_ARN ?? "",
  region: process.env.AWS_REGION ?? "",
  putConcurrency: input =>
    lambda.send(new PutFunctionConcurrencyCommand(input)),
  publish: input => sns.send(new PublishCommand(input)),
})
