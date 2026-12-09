---
title: "Amazon SQS"
description: "Local Amazon SQS console for Floci. Create queues, see what your app sent and act as a consumer yourself. Handy when you want to test producers, workers and dead-letter handling locally."
---

# ![](/icons/services/sqs.svg) Amazon SQS

Create queues, see what your app sent and act as a consumer yourself. Handy when you want to test producers, workers and dead-letter handling locally.

## Features

### Queues

- List queues with type, available and in-flight message counts and creation date; find by name.
- Create a Standard or FIFO queue, with content-based deduplication for FIFO. A name that's taken shows an error with a link to the existing queue.
- Encryption: SSE-SQS or SSE-KMS with a key you choose.
- Delete one or several queues; the dialog warns about Lambda triggers, dead-letter queues and SNS subscriptions, S3 notifications or EventBridge rules that point at them.
- **Stack: X** link to the CloudFormation stack that created the queue.

### Messages

- **Messages** tab: peek every message, in-flight ones included, without receiving it (receive count and visibility stay the same).
- Open a message to see its full body, message attributes and system attributes (group ID, deduplication ID, sequence number for FIFO).
- A message from an SNS subscription without raw delivery shows the message inside the SNS envelope, with an **SNS** badge and its topic; **Show SNS envelope** shows the whole envelope.
- **Auto refresh** keeps the list and the counts up to date.
- **Send message** with a body, plus message group ID and deduplication ID for FIFO queues; the dialog stays open to send more.
- **Poll for messages**: receive messages as a consumer would, then delete the ones you handled. Messages you leave come back after the visibility timeout.
- **Purge** every message in the queue.
- **Start DLQ redrive** on a dead-letter queue moves its messages back to the queues they came from.

### Lambda triggers

- List the functions that read the queue, with batch size and state.
- **Add trigger**: function, batch size, filter patterns, report batch item failures, enabled or not.
- Triggers pointing at deleted functions are flagged, with **Remove broken triggers**.

### Settings

- Type, dates, URL, ARN and encryption.
- **Connect** card: the queue URL from your machine and from a container in the compose, plus Node.js and Python code that sends, receives and deletes a message.
- Edit visibility timeout, delivery delay, message retention, maximum message size, receive wait time and content-based deduplication.
- Turn the dead-letter queue on or off, choose it and set maximum receives.
- Lists the queues that use this one as their dead-letter queue, the SNS subscriptions and EventBridge rules or schedules that send to it, and S3 or Lambda settings that send here.

## Typical workflow

1. Open **Queues** and choose **Create queue**. Pick **Standard** or **FIFO** and enter a name.
2. Copy the queue URL or the code from the **Connect** card on the **Settings** tab into your app.
3. Run your app, then check the **Messages** tab to see what it sent. Turn on **Auto refresh** to keep the list up to date.
4. Use **Send message** to feed your worker, or **Poll for messages** to read and delete messages as a consumer would.
5. To process messages with a function, add it on the **Lambda triggers** tab.

## Works with

- [AWS Lambda](./lambda): triggers read from queues; queues can be async and on-failure destinations.
- [Amazon SNS](./sns): topics fan out to queues through subscriptions.
- [Amazon S3](./s3): event notifications can send to a queue.
- [Amazon EventBridge](./eventbridge): rules and schedules can target a queue.
- [AWS Step Functions](./stepfunctions): task states that use a queue link to it.
- [AWS KMS](./kms): SSE-KMS encryption with a key you choose.
- [AWS CloudFormation](./cloudformation): queues made by a stack link to it.

## MCP tools

| Tool                 | What it does                                                                                   |
| -------------------- | ---------------------------------------------------------------------------------------------- |
| `sqs_read_queue`     | List queues with message counts and settings, get one, its DLQ sources or its Lambda triggers. |
| `sqs_peek_message`   | List the messages in a queue, in-flight ones included, without receiving them.                 |
| `sqs_create_queue`   | Create a standard or FIFO queue.                                                               |
| `sqs_update_queue`   | Change a queue's settings and dead-letter queue.                                               |
| `sqs_delete_queue`   | Delete queues and their messages.                                                              |
| `sqs_send_message`   | Send a message (group and deduplication IDs for FIFO).                                         |
| `sqs_poll_message`   | Receive up to 10 messages as a consumer would.                                                 |
| `sqs_delete_message` | Delete received messages.                                                                      |
| `sqs_purge_queue`    | Delete every message in a queue.                                                               |
| `sqs_start_redrive`  | Move a dead-letter queue's messages back to their source queues.                               |
| `sqs_add_trigger`    | Run a Lambda function when messages arrive in a queue.                                         |

See the [MCP guide](../guide/mcp).

## Limitations

- Queue URLs use `localhost.floci.io`, which resolves to `127.0.0.1` through public DNS. If you work offline, add `127.0.0.1 localhost.floci.io` to `/etc/hosts`.
- If you delete a dead-letter queue, Floci drops the source queue's failed messages for good.
- Floci accepts a second trigger for the same queue and function, but the console blocks it.
- Floci stores the KMS key of a queue but ignores its state, so a disabled key keeps working.
- The **Other senders** list scans every bucket, function and SES configuration set when the page opens, so it gets slow once you have hundreds of them.
