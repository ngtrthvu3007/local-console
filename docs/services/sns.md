---
title: "Amazon SNS"
description: "Local Amazon SNS console for Floci. Create topics, wire them to queues, functions and HTTP endpoints, and publish test messages. Any text messages your app sends land in a local SMS inbox."
---

# ![](/icons/services/sns.svg) Amazon SNS

Create topics, wire them to queues, functions and HTTP endpoints, and publish test messages. Any text messages your app sends land in a local SMS inbox.

## Features

### Topics

- List topics with type and subscription count; find by name.
- Create a Standard or FIFO topic, with content-based deduplication for FIFO. A name that's taken shows an error with a link to the existing topic.
- Encrypt messages with a KMS key you choose.
- Delete one or several topics; the dialog warns about subscriptions that stop delivering and S3 notifications or EventBridge rules that point at them.
- **Publish message** with a subject, body, message attributes (String or Number) and, for FIFO, message group ID and deduplication ID; the dialog stays open to publish more.
- **Copy ARN** and a **Stack: X** link to the CloudFormation stack that created the topic.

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
- **Publish text message** to an E.164 phone number, as Transactional or Promotional.
- **Delete all** text messages.

## Typical workflow

1. Open **Topics** and choose **Create topic**.
2. On the **Subscriptions** tab, choose **Create subscription** and pick a queue or function. Add a filter policy if you need one.
3. Choose **Publish message**, add the message attributes your filter matches, and publish.
4. Check that the message arrived on the queue's **Messages** tab or in the function's logs.

## Works with

- [Amazon SQS](./sqs): queues subscribe to topics; the queue page lists its subscriptions.
- [AWS Lambda](./lambda): functions subscribe to topics; topics can be async and on-failure destinations. A function that fails is called again up to 2 times, about 1 and 2 minutes apart (checked on Floci 2.6.0); the function's **Monitor** tab says so.
- [Amazon S3](./s3): event notifications can publish to a Standard topic.
- [Amazon SES](./ses): configuration sets send mail events to a topic.
- [Amazon EventBridge](./eventbridge): rules and schedules can target a topic.
- [AWS Step Functions](./stepfunctions): task states that publish to a topic link to it.
- [Amazon Cognito](./cognito): links to the SMS inbox filtered by a user's phone number.
- [AWS KMS](./kms): topic encryption with a key you choose.
- [AWS CloudFormation](./cloudformation): topics made by a stack link to it.

## MCP tools

| Tool                      | What it does                                                                 |
| ------------------------- | ---------------------------------------------------------------------------- |
| `sns_read_topic`          | List topics, get one, or its subscriptions with filter policies.             |
| `sns_read_sms`            | List the text messages apps sent in this region, filtered by number or text. |
| `sns_create_topic`        | Create a standard or FIFO topic, optionally encrypted.                       |
| `sns_delete_topic`        | Delete a topic and its subscriptions.                                        |
| `sns_publish_message`     | Publish a message with attributes (group and deduplication IDs for FIFO).    |
| `sns_create_subscription` | Subscribe a queue, a function or an HTTP(S) URL, with a filter policy.       |
| `sns_update_subscription` | Change a subscription's filter policy or raw delivery.                       |
| `sns_delete_subscription` | Delete a subscription.                                                       |
| `sns_publish_sms`         | Send a text message to a phone number.                                       |
| `sns_delete_sms`          | Delete every text message, in every region.                                  |

Not on by default: add `sns` to `services`, or use `services=all`. See the [MCP guide](../guide/mcp).

## Limitations

- Floci never delivers email and SMS subscriptions (they stay pending), so the console offers only SQS, Lambda and HTTP(S) subscriptions.
- SMS published to a topic isn't captured. Publishing straight to a phone number is.
- The SMS inbox is shared by every region, and Floci can only clear it all at once. **Delete all** deletes every text message in every region.
- Floci calls HTTP(S) endpoints from its container, where `localhost` is Floci itself. To reach an app on your machine, use `host.docker.internal`.
- Floci accepts standard topic → FIFO queue and FIFO topic → Lambda or HTTP(S) subscriptions, which AWS rejects, so the console blocks them.
- Floci stores the KMS key of a topic but ignores its state, so a disabled key keeps working.
- The **Other senders** list scans every bucket, function and SES configuration set when the page opens, so it gets slow once you have hundreds of them.
