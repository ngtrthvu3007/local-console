---
title: "AWS Step Functions"
description: "Local AWS Step Functions console for Floci. Create state machines or run the ones your app deployed. Follow each run step by step, and stop one that's stuck."
---

# ![](/icons/services/stepfunctions.svg) AWS Step Functions

Create state machines, or run the ones your app deployed to Floci. Follow each run step by step, and stop one that's stuck.

![Input, output and steps of a Step Functions execution](/images/stepfunctions.png)

## Features

### State machines

- List state machines with type (Standard or Express) and creation date; find by name.
- **Create state machine** with a name, a type and a definition in Amazon States Language. A small working definition is filled in to start from.
- **Edit** the definition. The name and type can't change. If Floci refuses the definition, its error shows and your text stays in the editor.
- **Delete** a state machine.
- **Definition** tab with the workflow JSON.
- **Connect** card with Node.js and Python code that starts an execution and reads its status.
- Link to the log group set in the logging configuration.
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

1. Open **State machines** and choose **Create state machine**, or select one you deployed with CDK or the AWS CLI.
2. Choose **Start execution**, enter an input JSON and start it. The new execution opens.
3. On the execution page, follow the steps table. Select a step to read its input and output.
4. If a Task fails, follow its resource link to the Lambda function and check its logs.

## Works with

- [AWS Lambda](./lambda.md): Task steps invoke functions.
- [Amazon SQS](./sqs.md): Task steps send messages to queues.
- [Amazon DynamoDB](./dynamodb.md): Task steps read and write tables.
- [Amazon SNS](./sns.md): Task steps publish to topics.
- [Amazon ECS](./ecs.md): Task steps run tasks on clusters.
- [Amazon EventBridge](./eventbridge.md): rules and schedules can start executions.
- [AWS CloudFormation](./cloudformation.md): **Stack: X** link for state machines a stack created.

## MCP tools

<!--@include: ../guide/mcp.md#stepfunctions-->

Not on by default: add `stepfunctions` to `services`, or use `services=all`. See the [MCP guide](../guide/mcp.md).

## Limitations

- Floci cuts `Wait` and `Retry` at 30 seconds.
- The **Executions** tab stays empty for an Express state machine: Floci doesn't list those executions, like AWS. **Start execution** still opens the new one. Floci before 2.8.0 lists them.
- A Distributed Map shows up as a single row: Floci sends no events for its iterations.
- On Floci 2.6.0, only some `aws-sdk:*` tasks run: any DynamoDB action, `s3:putObject`, `sqs:sendMessage`, `sns:publish` and a few others. Most others, such as `s3:getObject`, `s3:listObjectsV2`, `lambda:invoke`, `secretsmanager:getSecretValue` or `ssm:getParameter`, fail with `States.TaskFailed: Unsupported resource`. To get around it, call a Lambda function that uses the SDK instead.
- Deleting a state machine leaves its executions in Floci. Create one with the same name and the old executions show up in its list. Reusing an old execution name fails with `ExecutionAlreadyExists`.
- Floci doesn't check the IAM role of a state machine. One created here gets a placeholder role; editing keeps the role it has.
- Step Functions doesn't write any logs in Floci.
