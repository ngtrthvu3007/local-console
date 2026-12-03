---
title: "Amazon SNS"
description: "Local Amazon SNS console for Floci. Create topics, wire them to queues, functions and HTTP endpoints, and publish test messages; text messages your app sends land in a local SMS inbox."
---

# ![](/icons/services/sns.svg) Amazon SNS

Create topics, wire them to queues, functions and HTTP endpoints, and publish test messages; text messages your app sends land in a local SMS inbox.

## Features

### Topics

- List topics with type and subscription count; find them by name.
- Create a Standard or FIFO topic, with content-based deduplication for FIFO.
- Encrypt messages with a KMS key you choose.
- Delete one or several topics; the dialog warns about subscriptions that stop delivering and S3 notifications or EventBridge rules that point at them.
- **Publish message** with a subject, body, message attributes (String or Number) and, for FIFO, message group ID and deduplication ID; the dialog stays open to publish more.
- **Copy ARN** and a **Stack:** link to the CloudFormation stack that created the topic.

### Subscriptions

- **Subscriptions** tab: protocol, endpoint (linked to the queue or function), status, raw delivery and filter policy.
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
- **Publish text message** to any phone number, as Transactional or Promotional.
- **Delete all** text messages.

## Typical workflow

1. Open **Topics** and choose **Create topic**.
2. On the **Subscriptions** tab, choose **Create subscription** and pick a queue or function; add a filter policy if needed.
3. Choose **Publish message**, add message attributes your filter matches, and publish.
4. Check delivery on the queue's **Messages** tab or the function's logs.

## Works with

- [Amazon SQS](./sqs): queues subscribe to topics; the queue page lists its subscriptions.
- [AWS Lambda](./lambda): functions subscribe to topics; topics can be async and on-failure destinations.
- [Amazon S3](./s3): event notifications can publish to a Standard topic.
- [Amazon SES](./ses): configuration sets send mail events to a topic.
- [Amazon EventBridge](./eventbridge): rules and schedules can target a topic.
- [AWS Step Functions](./stepfunctions): task states that publish to a topic link to it.
- [Amazon Cognito](./cognito): links to the SMS inbox filtered by a user's phone number.
- [AWS KMS](./kms): topic encryption with a key you choose.
- [AWS CloudFormation](./cloudformation): topics made by a stack link to it.

## Limitations

- Floci never delivers email and SMS subscriptions (they stay pending), so the console offers SQS, Lambda and HTTP(S) subscriptions only.
- SMS published to a topic isn't captured; publishing straight to a phone number is.
- The SMS inbox is shared by every region, and Floci can only clear it all at once: **Delete all** deletes every text message in every region.
- Floci calls HTTP(S) endpoints from its container, where `localhost` is Floci itself. For an app on your machine use `host.docker.internal`.
- Floci accepts standard topic → FIFO queue and FIFO topic → Lambda or HTTP(S) subscriptions, which AWS rejects; the console blocks them.
- Floci stores the KMS key of a topic but ignores its state: a disabled key keeps working.
- The **Other senders** list scans every bucket, function and SES configuration set when the page opens, so it is slow with hundreds of them.
