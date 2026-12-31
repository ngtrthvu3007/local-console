---
title: "Amazon EventBridge"
description: "Local Amazon EventBridge console for Floci. Send events through buses, route them with rules, and run targets on a schedule with EventBridge Scheduler. Use it to test your event-driven flows locally against Floci."
---

# ![](/icons/services/eventbridge.svg) Amazon EventBridge

Send events through buses, route them with rules, and run targets on a schedule with EventBridge Scheduler. Use it to test your event-driven flows locally against Floci.

![Targets of an EventBridge rule](/images/eventbridge.png)

## Features

### Event buses

- List event buses with their ARN; find by name. A bus name opens its rules.
- **Create event bus** and delete buses (the `default` bus can't be deleted). The delete dialog shows how many rules each bus has and warns when schedules or other resources still point at it.
- **Send events**: pick a bus, enter a source, detail type and JSON detail; the dialog stays open so you can send again, and shows the event ID with a copy button.

### Rules

- List the rules of a bus (choose the bus at the top) with type, state and number of targets; find by name.
- **Event senders**: Lambda functions (async destinations) and SES configuration sets that send events to the bus.
- **Create rule** and **Edit**: event pattern rules on any bus, or schedule rules (`rate(…)` / `cron(…)`) on the `default` bus. Schedule rules invoke their targets on time.
- **Test pattern**: check the pattern against a sample event (Match / No match) before saving.
- **Enable**, **Disable** and **Delete** one or more rules.

### Rule page

- **Targets** tab: **Add target** (Lambda function, SQS queue, SNS topic, event bus, Step Functions state machine or ECS task), **Edit** (you can't change a target's type or resource: add a new target instead) and **Remove** targets. Targets link to their resource page; the table shows each target's input and dead-letter queue.
- **Input**: send the matched event, an **Input transformer** that picks values from the event (input paths) and fills them into a template, a **Constant** JSON, or one part of the event by **Input path** (for example `$.detail`).
- **Dead-letter queue** (a standard SQS queue) and **Retry attempts** (0 to 185): events a target still can't take after the retries go to the queue.
- FIFO queue targets ask for a message group ID; ECS task targets ask for a task definition, revision, subnets and security groups.
- **Details** tab: type, state, event bus, description, ARN, schedule expression or event pattern.
- **Connect** card with Node.js and Python code that sends a sample event (source `my.app`, detail type `OrderCreated`) to the rule's bus. Change it to match your pattern.
- **Copy ARN**; **Stack: X** link when the rule was created by CloudFormation.

### Schedules (EventBridge Scheduler)

- List schedules of all groups or one group, with group, target and state; find by name.
- **Create group** and **Delete group** in the **Actions** menu (deleting a group deletes its schedules; the `default` group can't be deleted).
- **Create schedule** and **Edit**: one-time (date and time) or recurring cron, both with a time zone, or recurring rate (minutes, hours or days).
- One-time schedules can **Delete after completion**.
- Flexible time window: off, or flexible with a window in minutes.
- Targets: Lambda function, SQS queue (message group ID for FIFO), SNS topic, event bus (with source and detail type), Step Functions state machine or ECS task, with an optional JSON input that can use placeholders like `<aws.scheduler.scheduled-time>`.
- **Enable**, **Disable** and **Delete** one or more schedules.

### Schedule page

- Schedule: expression, time zone, flexible time window, state, group, delete after completion, description and ARN.
- Target: type, resource link, dead-letter queue and input.
- **Connect** card with Node.js and Python code that creates a schedule with the same timing, target and input. FIFO, event bus and ECS targets need a few more settings, which you add yourself.
- **Copy ARN**; **Stack: X** link when the schedule was created by CloudFormation.

### Seen from other services

- SQS queue and SNS topic pages list the rules and schedules that send events to them.
- A Lambda function's Triggers tab lists the rules and schedules that invoke it.

## Typical workflow

1. Open **Rules** with the `default` bus selected and choose **Create rule**.
2. Enter a name and keep **Event pattern**. Write a pattern such as `{"source": ["my.app"]}`, check it under **Test pattern**, then choose **Create rule**.
3. On the **Targets** tab, choose **Add target** and pick a Lambda function or SQS queue.
4. Open **Event buses**, choose **Send events**, keep source `my.app`, enter a detail type such as `OrderCreated` and send.
5. EventBridge doesn't tell you which target got the event. Poll the queue, or open the function's **Monitor** tab.

## Works with

- [AWS Lambda](./lambda.md): rule and schedule targets; async invocation destinations can send to a bus.
- [Amazon SQS](./sqs.md): rule and schedule targets, including FIFO queues.
- [Amazon SNS](./sns.md): rule and schedule targets.
- [AWS Step Functions](./stepfunctions.md): start an execution from a rule or schedule.
- [Amazon ECS](./ecs.md): run a task from a rule or schedule.
- [Amazon SES](./ses.md): configuration sets send email events to the `default` bus (source `aws.ses`).
- [AWS CloudFormation](./cloudformation.md): rules and schedules created by a stack link to it.

## MCP tools

<!--@include: ../guide/mcp.md#eventbridge-->

Not on by default: add `eventbridge` to `services`, or use `services=all`. See the [MCP guide](../guide/mcp.md).

## Limitations

- Floci before 2.7.0 never matches `anything-but` with `wildcard` in event patterns, neither in **Test pattern** nor in real routing. The rule form tells you when your pattern uses it.
- Rules deliver to Kinesis streams, but the console doesn't offer Kinesis targets. Add them with the CLI or IaC instead. On Floci before 2.8.0, schedules with a Kinesis target never deliver, and the console marks them "(Floci doesn't deliver to Kinesis)". Floci accepts CloudWatch Logs targets but never delivers to them.
- Send an event to a bus that doesn't exist and Floci drops it, though it still returns an event ID. That's why **Send events** only lists existing buses.
- A one-time schedule set in the past runs right away. AWS rejects it.
- Floci ignores the flexible time window and fires at the scheduled time.
- An ECS target with a bad network configuration reports success, but the task doesn't start. That's why the target forms always ask for subnets.
- On AWS, the dead-letter queue needs a policy that lets EventBridge send to it. Floci doesn't check, so it works here without one.
