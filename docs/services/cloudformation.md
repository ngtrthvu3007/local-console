---
title: "AWS CloudFormation"
description: "Local AWS CloudFormation console for Floci. See what CDK, SAM or the AWS CLI deployed to Floci, why a deploy failed and which resources Floci only stubbed. You can also create and edit small stacks from a YAML template right here."
---

# ![](/icons/services/cloudformation.svg) AWS CloudFormation

See what CDK, SAM or the AWS CLI deployed to Floci, why a deploy failed and which resources Floci only stubbed. You can also create and edit small stacks from a YAML template right here.

## Features

### Stacks

- List stacks with status, created and updated dates; find by name.
- Create a stack from a YAML template (starts from a sample with an SQS queue) and **Deploy** it.
- **Edit template** of a stack and deploy it again; locked for CDK stacks and while the stack is in progress.
- Delete a stack; a stack stuck in `DELETE_FAILED` lists the resources that failed, with the reason and a link to each.
- Stack page shows status and reason, dates and description, and refreshes while the stack is in progress.
- Warning listing resources Floci stubbed, and a note for stacks waiting on a change set nobody executed.

### Events

- Every stack event with timestamp, logical ID, status and reason, and type; find events.
- **Failures only** toggle.
- Events of a nested stack link to that stack.
- Failed CDK custom resources point to the TLS setting they need.

### Resources

- Logical ID, physical ID, type and status of every resource; find resources.
- Physical IDs link to the resource's page in the console (Lambda function, queue, bucket, table, user pool…).
- Stubbed resources are marked **Stubbed by Floci**.

### Outputs

- Output keys, values and export names, with a copy button for each value.

### Stack links on other pages

- Resource pages across the console show **Stack: X** when a stack created the resource, with a reminder that changes made there are overwritten on the stack's next deploy.

## Typical workflow

1. Deploy your app to Floci with `cdk deploy` (or the AWS CLI).
2. Open **Stacks** and select the stack.
3. If the deploy failed, turn on **Failures only** on the **Events** tab to find the reason.
4. On the **Resources** tab, look for **Stubbed by Floci** badges and follow the links to the resources that were created.
5. Copy values from the **Outputs** tab into your app's configuration.

## Works with

- [AWS Lambda](./lambda): functions a stack creates link to their pages.
- [Amazon S3](./s3): buckets a stack creates link to their pages.
- [Amazon SQS](./sqs): queues a stack creates link to their pages.
- [Amazon DynamoDB](./dynamodb): tables a stack creates link to their pages.
- [Amazon CloudWatch Logs](./logs): log groups a stack creates link to their pages.

Most other services also show a **Stack: X** link on their resource pages.

## MCP tools

| Tool                          | What it does                                                                                                                                        |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cloudformation_read_stack`   | List stacks, get one with its outputs and the resources Floci stubbed, read its events, resources or template, or find which stack made a resource. |
| `cloudformation_deploy_stack` | Create a stack, or update it from a whole new template (YAML or JSON).                                                                              |
| `cloudformation_delete_stack` | Delete a stack with its resources and wait until it's gone.                                                                                         |

See the [MCP guide](../guide/mcp).

## Limitations

- Floci stubs resource types it doesn't support (for example `AWS::AmazonMQ::Broker`, `AWS::Glue::*`). The stack ends `CREATE_COMPLETE`, but nothing is created. A stack that works on Floci may still not deploy on AWS.
- A `Ref` to an undeclared parameter becomes a literal string. `OnFailure` and `DisableRollback` are ignored: a failed create always rolls back.
- CDK Node.js custom resources (`autoDeleteObjects`, `BucketDeployment`, `AwsCustomResource`, `logRetention`) fail with `ECONNREFUSED …:443`. To fix it, run Floci with `FLOCI_TLS_ENABLED=true` (see [Configuration](../guide/configuration#floci-settings)).
- If you delete a stack's resource by hand, the stack stays `CREATE_COMPLETE`. Recreate the resource with the same name before you delete the stack, or `DeleteStack` can end in `DELETE_FAILED`.
- If a bucket in the stack still has objects, `DeleteStack` ends in `DELETE_FAILED`.
- A **Stack: X** link can take up to 30 seconds to appear after a stack is created, so give it a moment.
