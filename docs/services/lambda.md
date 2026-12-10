---
title: "AWS Lambda"
description: "Local AWS Lambda console for Floci. Write, deploy and test functions on Floci without a build pipeline. Edit Node.js or Python code on the page, invoke it with a test event, read its logs and wire it to S3, SQS, DynamoDB and Kinesis."
---

# ![](/icons/services/lambda.svg) AWS Lambda

Write, deploy and test functions on Floci without a build pipeline. Edit Node.js or Python code on the page, invoke it with a test event, read its logs and wire it to S3, SQS, DynamoDB and Kinesis.

![Lambda function code](/images/lambda.png)

## Features

### Functions

- List functions with runtime, code size, memory and last modified date; find by name.
- Create a function (Node.js 24/22, Python 3.14–3.11) that starts with Hello world code; memory, timeout and environment variables under **Additional settings**.
- Creating a function with a name that's taken shows an error with a link to the existing function.
- Delete one or more functions, optionally with their log groups and their queue and stream triggers.
- Delete dialog warns when a Cognito user pool trigger, a Secrets Manager rotation or another setting still uses the function.
- Function overview with ARN, runtime, handler and last modified date, and a **Stack: X** link when CloudFormation created it, with a reminder that the stack's next deploy overwrites changes made here.

### Code

- Edit the code in the browser, file by file, then **Deploy**.
- Only Node.js and Python functions packaged as `.zip`, up to 3 MB, can be edited on the page; others are view, test and configure only.
- Leaving the page with changes that aren't deployed asks for confirmation.

### Test

- Invoke synchronously or asynchronously with an event JSON.
- Start from a template: Hello world, S3 Put, SQS message, API Gateway REST (v1), API Gateway HTTP API (v2), DynamoDB Stream, SNS, EventBridge (scheduled), Kinesis.
- Save, edit and delete named test events (kept in this browser only).
- Synchronous result shows status, duration, request ID, response and log output.
- **Parse body as JSON** pretty-prints a JSON string `body` (API Gateway style responses).
- Asynchronous result links to the function's logs in **Monitor**.

### Monitor

- Log events of the function's log group, with a time range (15m, 1h, 1d, 7d), a filter and auto refresh.
- Error lines (`ERROR`, tracebacks, exceptions, JSON logs with `"level": "ERROR"`) get an **Error** badge, **Errors only** shows just those among the loaded events, and JSON at the end of a line is pretty-printed.
- **View in CloudWatch Logs** opens the full log group.
- A note says how failed asynchronous invocations (SNS, S3, EventBridge) are retried, from the function's **Asynchronous invocation** settings: by default up to 2 times, about 1 and 2 minutes apart (checked on Floci 2.6.0).

### Configuration

- Edit general configuration: description, memory, timeout, runtime, handler.
- View ephemeral storage, role and architecture.
- Edit environment variables and choose the KMS key that encrypts them.
- **Connect** card with Node.js and Python code that invokes the function.
- Asynchronous invocation: retry attempts, maximum event age, **On success** and **On failure** destinations (SQS queue, SNS topic, Lambda function or event bus), or remove the settings.

### Triggers

- Add an S3 trigger: bucket, event types (`s3:ObjectCreated:*`, `s3:ObjectRemoved:*`), prefix and suffix; **Upload a file** to try it right away.
- Add an SQS trigger: queue, batch size, filter patterns, **Report batch item failures**.
- Add a DynamoDB stream or Kinesis trigger: starting position, batch size, filter patterns, retry attempts, maximum record age, on-failure SQS queue or SNS topic.
- Edit, enable, disable and delete queue and stream triggers; delete S3 triggers and SNS subscriptions.
- See SNS subscriptions, EventBridge rules and schedules, Cognito user pool triggers, Secrets Manager rotations, API Gateway routes and methods whose integration calls the function (with a warning when no permission lets API Gateway invoke it) and Step Functions state machines whose Task calls it, each linked to its page.
- **Other senders**: other functions whose asynchronous destinations point at this one.

## Typical workflow

1. Open **Functions** and choose **Create function**. Pick a runtime and create it.
2. On the **Code** tab, edit the handler and choose **Deploy**.
3. On the **Test** tab, pick a template or write an event. Choose **Test**, then read the response and log output.
4. On the **Triggers** tab, choose **Add trigger** and connect a bucket, queue, table or stream.
5. Check later runs on the **Monitor** tab.

## Deploy from the command line

SDK calls inside a function reach Floci on their own, because Floci sets `AWS_ENDPOINT_URL` and credentials in the container.

```bash
zip function.zip index.mjs
aws lambda create-function --function-name my-function \
  --runtime nodejs22.x --handler index.handler \
  --role arn:aws:iam::000000000000:role/lambda-role \
  --zip-file fileb://function.zip \
  --region ap-southeast-1 \
  --endpoint-url http://localhost:4566
```

## Works with

- [Amazon S3](./s3): object notifications run the function.
- [Amazon SQS](./sqs): queues trigger the function and receive its destinations.
- [Amazon DynamoDB](./dynamodb): table streams trigger the function.
- [Amazon Kinesis Data Streams](./kinesis): data streams trigger the function.
- [Amazon SNS](./sns): topic subscriptions show on the **Triggers** tab; topics can be destinations.
- [Amazon EventBridge](./eventbridge): rules and schedules that target the function show on the **Triggers** tab; event buses can be destinations.
- [Amazon API Gateway](./apigateway): routes and methods that call the function show on the **Triggers** tab.
- [Amazon Cognito](./cognito): user pool triggers call the function.
- [AWS Secrets Manager](./secretsmanager): secrets use the function for rotation.
- [AWS Step Functions](./stepfunctions): Task steps link to the function they invoke; state machines that call the function show on the **Triggers** tab.
- [AWS KMS](./kms): a key encrypts the function's environment variables.
- [Amazon CloudWatch Logs](./logs): the function writes to its log group.
- [AWS CloudFormation](./cloudformation): functions created by a stack link to it.

## MCP tools

| Tool                     | What it does                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------- |
| `lambda_read_function`   | List functions, get one's configuration, read its code files, triggers or logs.       |
| `lambda_create_function` | Create a Node.js or Python function with Hello world code.                            |
| `lambda_update_function` | Change memory, timeout, runtime, handler, environment variables and async invocation. |
| `lambda_deploy_code`     | Change text files of the package and deploy, like the Code tab.                       |
| `lambda_invoke_function` | Invoke with a JSON event or a sample event, sync or async.                            |
| `lambda_add_trigger`     | Run the function on S3 events, an SQS queue, a DynamoDB stream or a Kinesis stream.   |
| `lambda_update_trigger`  | Change a queue or stream trigger, or turn it on or off.                               |
| `lambda_delete_trigger`  | Delete a trigger: queue or stream, S3 notification or SNS subscription.               |
| `lambda_delete_function` | Delete functions with their log groups and queue / stream triggers.                   |

See the [MCP guide](../guide/mcp).

## Limitations

- Floci downloads the runtime image on the first invoke (Node.js is about 140 MB), so the first test is slow and fails if you're offline.
- Floci before 2.6.0 created an `awslambda-<region>-tasks` bucket with the first function. If you kept data from that version, the bucket still shows in the S3 bucket list.
- Floci keeps a deleted function's queue and stream triggers, and they run again if you create a function with the same name. The delete dialog removes them by default, and queue, table and stream pages offer **Remove broken triggers**.
- Floci accepts a second trigger for the same queue or stream and function, but the console blocks it.
- Floci stores the environment encryption key but ignores its state, so a disabled key keeps working.
- The **Other senders** list scans every bucket, function and SES configuration set when the page opens, so it's slow if you have hundreds of them.
