---
title: "AWS Step Functions"
description: "Local AWS Step Functions console for Floci. Run the state machines you deployed to Floci with CDK or the AWS CLI, follow each execution step by step and stop a stuck run."
---

# ![](/icons/services/stepfunctions.svg) AWS Step Functions

Run the state machines you deployed to Floci with CDK or the AWS CLI, follow each execution step by step and stop a stuck run.

## Features

### State machines

- List state machines with type (Standard or Express) and creation date; find by name
- Read-only **Definition** tab with the workflow JSON
- **Connect** card with Node.js and Python code that starts an execution and reads its status
- Copy the ARN; **Stack: X** link when CloudFormation created the state machine

### Executions

- **Start execution** with an optional name and an input JSON, then open the new execution
- **Executions** tab with status, start time and duration; filter by status; refreshes while executions run
- Execution page: status, input, output, and the error and cause of a failed run
- **Stop execution** while it runs; copy the execution ARN

### Steps

- Steps table built from the execution history: type, status, start time, duration and resource
- Map and Parallel steps expand into their iterations and branches
- Select a step to see its input, output and error
- Task steps link to the Lambda function, SQS queue, DynamoDB table, SNS topic, nested state machine or ECS cluster they call

## Typical workflow

1. Deploy a state machine with CDK or the AWS CLI, then open **State machines** and select it.
2. Choose **Start execution**, enter an input JSON and start it.
3. On the execution page, follow the steps table and select a step to read its input and output.
4. If a Task fails, follow its resource link to the Lambda function and check its logs.

## Works with

- [AWS Lambda](./lambda): Task steps invoke functions
- [Amazon SQS](./sqs): Task steps send messages to queues
- [Amazon DynamoDB](./dynamodb): Task steps read and write tables
- [Amazon SNS](./sns): Task steps publish to topics
- [Amazon ECS](./ecs): Task steps run tasks on clusters
- [Amazon EventBridge](./eventbridge): rules and schedules can start executions
- [AWS CloudFormation](./cloudformation): **Stack: X** link for state machines a stack created

## Limitations

- Floci cuts `Wait` and `Retry` at 30 seconds.
- A Distributed Map emits no iteration events, so it shows as one row.
- Most `aws-sdk:*` task integrations fail with `States.TaskFailed: Unsupported resource`: have the task call a Lambda function that uses the SDK instead.
- Deleting a state machine leaves its executions in Floci: create one with the same name again and the old executions are listed, and an old execution name fails with `ExecutionAlreadyExists`.
- Step Functions writes no logs in Floci.
