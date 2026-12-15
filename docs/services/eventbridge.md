---
title: "Amazon EventBridge"
description: "Local Amazon EventBridge console for Floci. Send events through buses, route them with rules, and run targets on a schedule with EventBridge Scheduler. Use it to test your event-driven flows locally against Floci."
---

# ![](/icons/services/eventbridge.svg) Amazon EventBridge

Send events through buses, route them with rules, and run targets on a schedule with EventBridge Scheduler. Use it to test your event-driven flows locally against Floci.

## Features

### Event buses

- List event buses with their ARN; find by name. A bus name opens its rules.
- **Create event bus** and delete buses (the `default` bus can't be deleted). The delete dialog lists each bus's rules and warns when schedules or other resources still point at it.
- **Send events**: pick a bus, enter a source, detail type and JSON detail; the dialog stays open so you can send again.

### Rules

- List the rules of a bus (choose the bus at the top) with type, state and number of targets; find by name.
- **Event senders**: Lambda functions (async destinations) and SES configuration sets that send events to the bus.
- **Create rule** and **Edit**: event pattern rules on any bus, or schedule rules (`rate(…)` / `cron(…)`) on the `default` bus. Schedule rules invoke their targets on time.
- **Test pattern**: check the pattern against a sample event (Match / No match) before saving.
- **Enable**, **Disable** and **Delete** one or more rules.

### Rule page

- **Targets** tab: **Add target** (Lambda function, SQS queue, SNS topic, event bus, Step Functions state machine or ECS task) and **Remove** targets. Targets link to their resource page.
- FIFO queue targets ask for a message group ID; ECS task targets ask for a task definition, revision, subnets and security groups.
- **Details** tab: type, state, event bus, description, ARN, schedule expression or event pattern.
- **Connect** card with Node.js and Python code that sends an event the rule matches.
- **Copy ARN**; **Stack: X** link when the rule was created by CloudFormation.

### Schedules (EventBridge Scheduler)

- List schedules of all groups or one group, with group, target and state; find by name.
- **Create group** and **Delete group** (deleting a group deletes its schedules; the `default` group can't be deleted).
- **Create schedule** and **Edit**: one-time (date and time), recurring rate (minutes, hours or days) or recurring cron, with a time zone.
- One-time schedules can **Delete after completion**.
- Flexible time window: off, or flexible with a window in minutes.
- Targets: Lambda function, SQS queue (message group ID for FIFO), SNS topic, event bus (with source and detail type), Step Functions state machine or ECS task, with an optional JSON input that can use placeholders like `<aws.scheduler.scheduled-time>`.
- **Enable**, **Disable** and **Delete** one or more schedules.

### Schedule page

- Schedule: expression, time zone, flexible time window, state, group, delete after completion, description and ARN.
- Target: type, resource link and input.
- **Connect** card with Node.js and Python code that creates the same schedule.
- **Copy ARN**; **Stack: X** link when the schedule was created by CloudFormation.

### Seen from other services

- SQS queue and SNS topic pages list the rules and schedules that send events to them.
- A Lambda function's Triggers tab lists the rules and schedules that invoke it.

## Typical workflow

1. Open **Rules** with the `default` bus selected and choose **Create rule**.
2. Enter a name and keep **Event pattern**. Write a pattern such as `{"source": ["my.app"]}`, check it under **Test pattern**, then choose **Create rule**.
3. On the **Targets** tab, choose **Add target** and pick a Lambda function or SQS queue.
4. Open **Event buses**, choose **Send events**, enter source `my.app` and send.
5. EventBridge doesn't report which target an event reached, so check delivery by polling the target queue or opening the function's Monitor tab.

## Works with

- [AWS Lambda](./lambda): rule and schedule targets; async invocation destinations can send to a bus.
- [Amazon SQS](./sqs): rule and schedule targets, including FIFO queues.
- [Amazon SNS](./sns): rule and schedule targets.
- [AWS Step Functions](./stepfunctions): start an execution from a rule or schedule.
- [Amazon ECS](./ecs): run a task from a rule or schedule.
- [Amazon SES](./ses): configuration sets send email events to the `default` bus (source `aws.ses`).
- [AWS CloudFormation](./cloudformation): rules and schedules created by a stack link to it.

## MCP tools

| Tool                                | What it does                                                                                                      |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `eventbridge_read_bus`              | List the event buses with their ARN.                                                                              |
| `eventbridge_read_rule`             | List the rules of a bus, or get one with its pattern or schedule expression and its targets.                      |
| `eventbridge_read_schedule`         | List schedules (all groups when none is given), get one, or list the schedule groups.                             |
| `eventbridge_test_pattern`          | Check whether an event pattern matches a sample event. Nothing is saved.                                          |
| `eventbridge_create_bus`            | Create an event bus.                                                                                              |
| `eventbridge_delete_bus`            | Delete buses together with their rules and targets. The `default` bus can't be deleted.                           |
| `eventbridge_put_event`             | Send one event to a bus, by name or ARN.                                                                          |
| `eventbridge_put_rule`              | Create a rule, or edit it: fields you leave out stay as they are. Send an event pattern or a schedule expression. |
| `eventbridge_set_rule_state`        | Enable or disable rules.                                                                                          |
| `eventbridge_delete_rule`           | Delete rules together with their targets.                                                                         |
| `eventbridge_add_target`            | Add a target to a rule, by name or ARN. An ECS target needs an existing cluster and task definition.              |
| `eventbridge_remove_target`         | Remove targets from a rule by id.                                                                                 |
| `eventbridge_create_schedule_group` | Create a schedule group.                                                                                          |
| `eventbridge_delete_schedule_group` | Delete a group together with its schedules. The `default` group can't be deleted.                                 |
| `eventbridge_put_schedule`          | Create a schedule, or edit it: fields you leave out stay as they are. Send a time, a rate or a cron expression.   |
| `eventbridge_set_schedule_state`    | Enable or disable schedules.                                                                                      |
| `eventbridge_delete_schedule`       | Delete schedules.                                                                                                 |

See the [MCP guide](../guide/mcp).

## Limitations

- Floci never matches `anything-but` with `wildcard` in event patterns, neither in **Test pattern** nor in real routing. The rule form tells you when your pattern uses it.
- Rules deliver to Kinesis streams, but the console doesn't offer Kinesis targets. Add them with the CLI or IaC instead. Schedules with a Kinesis target never deliver, and the console marks them "(Floci doesn't deliver to Kinesis)". Floci accepts CloudWatch Logs targets but never delivers to them.
- If you send an event to a bus that doesn't exist, Floci returns an event ID and then drops the event. That's why **Send events** only lists existing buses.
- A one-time schedule whose time has already passed runs right away in Floci, while AWS rejects it.
- Floci ignores the flexible time window and fires at the scheduled time.
- An ECS target with a bad network configuration reports success, but the task doesn't start. That's why the target forms always ask for subnets.
