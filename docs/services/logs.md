---
title: "Amazon CloudWatch Logs"
description: "Local CloudWatch Logs console for Floci. Read and search the logs that Lambda, ECS, RDS, DocumentDB, ElastiCache, Amazon MQ and your own apps write to Floci. You can also forward matching events to a Lambda function or a Kinesis stream."
---

# ![](/icons/services/logs.svg) Amazon CloudWatch Logs

Read and search the logs that Lambda, ECS, RDS, DocumentDB, ElastiCache, Amazon MQ and your own apps write to Floci. You can also forward matching events to a Lambda function or a Kinesis stream.

## Features

### Log groups

- List log groups with retention, stored bytes and creation date; filter by name prefix (for example `/aws/lambda/`).
- Create a log group with a retention period.
- Edit retention (only the values AWS allows, or **Never expire**).
- Delete one or more log groups, with their streams, events and subscription filters.
- Group page links to the function, database, cluster or broker that writes to it, and shows **Stack: X** when CloudFormation created it.
- **Send test event** to a log stream (created if it doesn't exist); matching subscription filters deliver it too.

### Search

- Search events across the group with text, JSON (`{ $.level = "ERROR" }`) or space-delimited filter patterns.
- Time range 15m, 1h, 1d or 7d, and auto refresh.
- Error lines (`ERROR`, tracebacks, exceptions, JSON logs with `"level": "ERROR"`) get an **Error** badge, **Errors only** shows just those among the loaded events, and JSON at the end of a line is pretty-printed.
- Each event links to its log stream.

### Log streams

- List log streams with their last event time.
- Open a stream to read its events, with auto refresh and **Load older events**.

### Subscription filters

- List filters with pattern and destination, linked to the Lambda function or Kinesis stream.
- Create a filter with a name, an optional filter pattern and a Lambda function or Kinesis stream destination.
- Delete a filter.

### Logs on other pages

- Lambda **Monitor** tab and ECS task logs show events in place, with a **View in CloudWatch Logs** link.
- RDS, DocumentDB, ElastiCache and Amazon MQ pages link to their log groups.

## Typical workflow

1. Open **Log groups** and filter by prefix, for example `/aws/lambda/`.
2. Select a group. On the **Search** tab, pick a time range and type a filter pattern such as `ERROR`.
3. Turn on **Auto refresh** while you reproduce the problem, so new events show up as they arrive.
4. Follow an event's log stream link to read the whole stream around it.

## Works with

- [AWS Lambda](./lambda): function logs, and subscription filters that invoke a function.
- [Amazon ECS](./ecs): task container logs.
- [Amazon RDS](./rds): database logs.
- [Amazon DocumentDB](./docdb): cluster audit logs.
- [Amazon ElastiCache](./elasticache): cluster engine logs.
- [Amazon MQ](./mq): broker logs.
- [Amazon Kinesis Data Streams](./kinesis): subscription filters that write to a stream.
- [AWS CloudFormation](./cloudformation): **Stack: X** link for log groups a stack created.

## MCP tools

| Tool                              | What it does                                                                                               |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `logs_read_log_group`             | List log groups, get one, or read its streams and subscription filters.                                    |
| `logs_read_event`                 | Read the events of a group by time range, text or JSON pattern and errors only, or the latest of a stream. |
| `logs_create_log_group`           | Create a log group with a retention.                                                                       |
| `logs_update_log_group`           | Change the retention of a group.                                                                           |
| `logs_delete_log_group`           | Delete log groups with their streams and events.                                                           |
| `logs_send_event`                 | Send one log event to a group.                                                                             |
| `logs_put_subscription_filter`    | Create a subscription filter, or change it: only the fields you send change.                               |
| `logs_delete_subscription_filter` | Delete subscription filters of a group.                                                                    |

See the [MCP guide](../guide/mcp).

## Limitations

- The console shows logs only, with no metrics or alarms.
- Floci ignores name patterns, so the list filters by prefix only.
- Floci keeps at most 20,000 log events per account.
- Floci delivers subscription filter events to Lambda (`event.awslogs.data`, base64 and gzipped) and Kinesis (gzipped JSON) without any permission or role.
- Floci accepts a third subscription filter on a group (AWS allows two) and retention values AWS rejects. The form only offers AWS values.
- Floci accepts an EventBridge target that points at a log group, but never delivers to it.
- Step Functions and API Gateway write no logs in Floci.
