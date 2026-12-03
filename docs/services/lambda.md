---
description: "Local AWS Lambda console for Floci. Write, deploy and test functions on Floci without a build pipeline: edit Node.js or Python code on the page, invoke it with a test event, read its logs and wire it to S3, SQS, DynamoDB and Kinesis."
---

# ![](/icons/services/lambda.svg) AWS Lambda

Write, deploy and test functions on Floci without a build pipeline: edit Node.js or Python code on the page, invoke it with a test event, read its logs and wire it to S3, SQS, DynamoDB and Kinesis.

![Lambda function code](/images/lambda.png)

## Features

### Functions

- List functions with runtime, code size, memory and last modified date; find by name
- Create a function (Node.js 24/22, Python 3.14–3.11) that starts with Hello world code; memory and timeout under **Additional settings**
- Delete one or more functions, optionally with their log groups and their queue and stream triggers
- Delete dialog warns when a Cognito user pool trigger, a Secrets Manager rotation or another setting still uses the function
- Function overview with ARN, runtime, handler and last modified date, and a **Stack: X** link when CloudFormation created it

### Code

- Edit the code in the browser, file by file, then **Deploy**
- Only Node.js and Python functions packaged as `.zip`, up to 3 MB, can be edited on the page; others are view, test and configure only
- Leaving the page with changes that aren't deployed asks for confirmation

### Test

- Invoke synchronously or asynchronously with an event JSON
- Start from a template: Hello world, S3 Put, SQS message, API Gateway
- Save, edit and delete named test events (kept in this browser only)
- Synchronous result shows status, duration, request ID, response and log output
- Asynchronous result links to the function's logs in **Monitor**

### Monitor

- Log events of the function's log group, with a time range (15m, 1h, 1d, 7d), a filter and auto refresh
- **View in CloudWatch Logs** opens the full log group

### Configuration

- Edit general configuration: description, memory, timeout, runtime, handler
- View ephemeral storage, role and architecture
- Edit environment variables and choose the KMS key that encrypts them
- **Connect** card with Node.js and Python code that invokes the function
- Asynchronous invocation: retry attempts, maximum event age, **On success** and **On failure** destinations (SQS queue, SNS topic, Lambda function or event bus), or remove the settings

### Triggers

- Add an S3 trigger: bucket, event types (`s3:ObjectCreated:*`, `s3:ObjectRemoved:*`), prefix and suffix; **Upload a file** to try it right away
- Add an SQS trigger: queue, batch size, filter patterns, **Report batch item failures**
- Add a DynamoDB stream or Kinesis trigger: starting position, batch size, filter patterns, retry attempts, maximum record age, on-failure SQS queue or SNS topic
- Edit, enable, disable and delete queue and stream triggers; delete S3 triggers and SNS subscriptions
- See SNS subscriptions, EventBridge rules and schedules, Cognito user pool triggers, Secrets Manager rotations and API Gateway routes that call the function, each linked to its page
- **Other senders**: other functions whose asynchronous destinations point at this one

## Typical workflow

1. Open **Functions** and choose **Create function**; pick a runtime and create it.
2. On the **Code** tab, edit the handler and choose **Deploy**.
3. On the **Test** tab, pick a template or write an event, then choose **Test** and read the response and log output.
4. On the **Triggers** tab, choose **Add trigger** and connect a bucket, queue, table or stream.
5. Check later runs on the **Monitor** tab.

## Works with

- [Amazon S3](./s3): object notifications run the function
- [Amazon SQS](./sqs): queues trigger the function and receive its destinations
- [Amazon DynamoDB](./dynamodb): table streams trigger the function
- [Amazon Kinesis Data Streams](./kinesis): data streams trigger the function
- [Amazon SNS](./sns): topic subscriptions show on the **Triggers** tab; topics can be destinations
- [Amazon EventBridge](./eventbridge): rules and schedules that target the function show on the **Triggers** tab; event buses can be destinations
- [Amazon API Gateway](./apigateway): routes and methods that call the function show on the **Triggers** tab
- [Amazon Cognito](./cognito): user pool triggers call the function
- [AWS Secrets Manager](./secretsmanager): rotation functions
- [AWS Step Functions](./stepfunctions): Task steps link to the function they invoke
- [AWS KMS](./kms): key that encrypts environment variables
- [Amazon CloudWatch Logs](./logs): the function's log group
- [AWS CloudFormation](./cloudformation): **Stack: X** link for functions a stack created

## Limitations

- Floci downloads the runtime image on the first invoke (Node.js about 440 MB), so the first test is slow and fails offline.
- Floci creates an `awslambda-<region>-tasks` bucket with the first function; it shows in the S3 bucket list.
- Floci keeps a deleted function's queue and stream triggers, and they run again if a function with the same name is created. The delete dialog removes them by default; queue, table and stream pages offer **Remove broken triggers**.
- Floci accepts a second trigger for the same queue or stream and function; the console blocks it.
- Floci stores the environment encryption key but ignores its state: a disabled key keeps working.
- The **Other senders** list scans every bucket, function and SES configuration set when the page opens, so it is slow with hundreds of them.
