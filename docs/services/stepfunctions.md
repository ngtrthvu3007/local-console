---
title: "AWS Step Functions"
description: "Local AWS Step Functions console for Floci. Run the state machines you deployed to Floci with CDK or the AWS CLI. You can follow each execution step by step and stop a run that's stuck."
---

# ![](/icons/services/stepfunctions.svg) AWS Step Functions

Run the state machines you deployed to Floci with CDK or the AWS CLI. You can follow each execution step by step and stop a run that's stuck.

## Features

### State machines

- List state machines with type (Standard or Express) and creation date; find by name.
- Read-only **Definition** tab with the workflow JSON.
- **Connect** card with Node.js and Python code that starts an execution and reads its status.
- Copy the ARN; **Stack: X** link when CloudFormation created the state machine.

### Executions

- **Start execution** with an optional name and an input JSON, then open the new execution.
- **Executions** tab with status, start time and duration; filter by status; refreshes while executions run.
- Execution page: status, input, output, and the error and cause of a failed run.
- **Stop execution** while it runs; copy the execution ARN.
- **New execution with same input** starts the state machine again with the input of the open execution.

### Steps

- Steps table built from the execution history: type, status, start time, duration and resource.
- Map and Parallel steps expand into their iterations and branches; each branch is named after its first state.
- Select a step to see its input, output and error, and for a Task the parameters it sent.
- Task steps link to the Lambda function, SQS queue, DynamoDB table, SNS topic, nested state machine or ECS cluster they call.

## Typical workflow

1. Deploy a state machine with CDK or the AWS CLI. Then open **State machines** and select it.
2. Choose **Start execution**, enter an input JSON and start it. The new execution opens.
3. On the execution page, follow the steps table. Select a step to read its input and output.
4. If a Task fails, follow its resource link to the Lambda function and check its logs.

## Works with

- [AWS Lambda](./lambda): Task steps invoke functions.
- [Amazon SQS](./sqs): Task steps send messages to queues.
- [Amazon DynamoDB](./dynamodb): Task steps read and write tables.
- [Amazon SNS](./sns): Task steps publish to topics.
- [Amazon ECS](./ecs): Task steps run tasks on clusters.
- [Amazon EventBridge](./eventbridge): rules and schedules can start executions.
- [AWS CloudFormation](./cloudformation): **Stack: X** link for state machines a stack created.

## MCP tools

| Tool                               | What it does                                                                                                       |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `stepfunctions_read_state_machine` | List state machines, or get one with its definition.                                                               |
| `stepfunctions_read_execution`     | List executions, get one, read its steps in the order the console shows them, or open one step's input and output. |
| `stepfunctions_start_execution`    | Start an execution, or start again with the same input as an earlier one.                                          |
| `stepfunctions_stop_execution`     | Stop a running execution.                                                                                          |

See the [MCP guide](../guide/mcp).

## Limitations

- Floci cuts `Wait` and `Retry` at 30 seconds.
- A Distributed Map emits no iteration events, so it shows up as a single row.
- On Floci 2.6.0, only some `aws-sdk:*` tasks run: any DynamoDB action, `s3:putObject`, `sqs:sendMessage`, `sns:publish` and a few others. Most others, such as `s3:getObject`, `s3:listObjectsV2`, `lambda:invoke`, `secretsmanager:getSecretValue` or `ssm:getParameter`, fail with `States.TaskFailed: Unsupported resource`. To get around it, have the task call a Lambda function that uses the SDK instead.
- Deleting a state machine leaves its executions in Floci. If you create one with the same name again, you'll see the old executions in its list, and reusing an old execution name fails with `ExecutionAlreadyExists`.
- Step Functions doesn't write any logs in Floci.
