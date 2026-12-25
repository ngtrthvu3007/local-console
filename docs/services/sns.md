---
title: "Amazon SNS"
description: "Local Amazon SNS console for Floci. Create topics, wire them to queues, functions and HTTP endpoints, and publish test messages. Any text messages your app sends land in a local SMS inbox."
---

# ![](/icons/services/sns.svg) Amazon SNS

Create topics, wire them to queues, functions and HTTP endpoints, and publish test messages. Any text messages your app sends land in a local SMS inbox.

![Subscriptions of an SNS topic](/images/sns.png)

## Features

### Topics

- List topics with type and subscription count; find by name.
- Create a Standard or FIFO topic, with content-based deduplication for FIFO. A name that's taken shows an error with a link to the existing topic.
- Encrypt messages with a KMS key you choose.
- Delete one or several topics; the dialog warns about subscriptions that stop delivering and S3 notifications or EventBridge rules that point at them.
- **Publish message** with a subject, body, message attributes (String or Number) and, for FIFO, message group ID and deduplication ID; the dialog stays open to publish more.
- **Copy ARN** and a **Stack: X** link to the CloudFormation stack that created the topic.

### Subscriptions

- **Subscriptions** tab: protocol, endpoint (linked to the queue or function), status, raw delivery, filter policy and dead-letter queue.
- **Create subscription** to an SQS queue, a Lambda function or an HTTP(S) URL.
- Raw message delivery for SQS and HTTP(S).
- Filter policy on message attributes or message body; **Edit filter policy** and **Edit raw delivery** on an existing subscription.
- HTTP(S) subscriptions show **Pending confirmation** until your app calls the `SubscribeURL` Floci sent it.
- Delete one or several subscriptions.

### Details

- Type, subscription count, ARN, encryption key and content-based deduplication.
- **Connect** card: the topic ARN and `AWS_ENDPOINT_URL` from your machine and from a container in the compose, plus Node.js and Python code that publishes.
- Lists EventBridge rules or schedules that send to the topic, and S3, Lambda or SES settings that send here.

### Text messaging (SMS)

- Inbox of the text messages your app sent: phone number, message and time; find by phone number or message.
- **Auto refresh** shows new messages as they arrive.
- **Publish text message** to an E.164 phone number, as Transactional or Promotional.
- **Delete all** text messages.

## Typical workflow

1. Open **Topics** and choose **Create topic**.
2. On the **Subscriptions** tab, choose **Create subscription** and pick a queue or function. Add a filter policy if you need one.
3. Choose **Publish message**, add the message attributes your filter matches, and publish.
4. Check that the message arrived on the queue's **Messages** tab or in the function's logs.

## Works with

- [Amazon SQS](./sqs.md): queues subscribe to topics; the queue page lists its subscriptions.
- [AWS Lambda](./lambda.md): functions subscribe to topics; topics can be async and on-failure destinations. If the function fails, Floci calls it again up to 2 times, about 1 and 2 minutes later (checked on Floci 2.6.0). The function's **Monitor** tab says so.
- [Amazon S3](./s3.md): event notifications can publish to a Standard topic.
- [Amazon SES](./ses.md): configuration sets send mail events to a topic.
- [Amazon EventBridge](./eventbridge.md): rules and schedules can target a topic.
- [AWS Step Functions](./stepfunctions.md): task states that publish to a topic link to it.
- [Amazon Cognito](./cognito.md): links to the SMS inbox filtered by a user's phone number.
- [AWS KMS](./kms.md): topic encryption with a key you choose.
- [AWS CloudFormation](./cloudformation.md): topics made by a stack link to it.

## MCP tools

<!--@include: ../guide/mcp.md#sns-->

Not on by default: add `sns` to `services`, or use `services=all`. See the [MCP guide](../guide/mcp.md).

## Limitations

- Floci never delivers to email and SMS subscriptions (they stay pending), so the console only offers SQS, Lambda and HTTP(S).
- A text message published to a topic doesn't reach the inbox. One sent straight to a phone number does.
- The SMS inbox is shared by every region, and Floci can only clear it all at once. **Delete all** deletes every text message in every region.
- Floci calls HTTP(S) endpoints from its container, where `localhost` is Floci itself. To reach an app on your machine, use `host.docker.internal`.
- AWS rejects a standard topic → FIFO queue and a FIFO topic → Lambda or HTTP(S). Floci accepts them, so the console blocks them.
- Disabling a topic's KMS key doesn't stop the topic: Floci keeps the key but ignores its state.
- **Other senders** checks every bucket, function and SES configuration set each time you open the **Details** tab. With hundreds of them, expect a wait.
