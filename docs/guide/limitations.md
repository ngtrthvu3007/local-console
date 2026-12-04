---
description: "Local Console shows what Floci does, so most limits below are Floci behaviour. The console is checked against **Floci 2.4.0**; other versions may differ. Where Floci differs from AWS, the console usually tells you on the page, blocks settings AWS would reject, or offers a fix. Each service page lists its own limitations in more detail. For errors and how to fix them, see Troubleshooting."
---

# Known limitations

Local Console shows what Floci does, so most limits below are Floci behaviour. The console is checked against **Floci 2.4.0**; other versions may differ. Where Floci differs from AWS, the console usually tells you on the page, blocks settings AWS would reject, or offers a fix. Each [service page](../services/) lists its own limitations in more detail. For errors and how to fix them, see [Troubleshooting](./troubleshooting).

## Local development only

- No authentication and no IAM. Floci doesn't check permissions either.
- The API (`/api`), the AWS proxy (`/aws`) and the MCP server (`/mcp`) only answer requests addressed to `localhost`, `127.0.0.1` or `[::1]`, and reject calls from other websites. Other websites can't embed the console in a frame. Keep its port published on `127.0.0.1`; never expose it on a network.
- Floci's own port (`4566`) is not protected by the console.
- A service or option Floci doesn't emulate isn't in the console either.

## Across services

- **Deleting a resource doesn't clean up references to it.** A deleted function, queue or topic leaves S3 notifications, SNS subscriptions and Lambda triggers pointing at it. The console marks them "(not found)" and offers to remove broken rules and triggers. Deleting a dead-letter queue drops the source queue's failed messages for good.
- **Floci accepts some settings AWS rejects** (overlapping S3 notification filters, duplicate triggers, standard topic → FIFO queue…). The console blocks them, but resources created with the CLI or IaC can still have them.
- **Linked KMS keys are stored but not enforced:** a disabled key keeps working, and a bucket's default encryption isn't applied to new objects.
- **Other senders** on queue, topic and function pages scans every bucket, function and SES configuration set when the page opens, so it is slow with hundreds of them.
- **Recently visited services** and the colour mode are kept in your browser; a private window starts empty.
- **Reset data** leaves ElastiCache, Amazon MQ and RDS containers running with no record left. Run `docker compose restart floci` afterwards; until then a new RDS database can fail to start on port `7001`.

## CloudFormation and CDK

- **A `CREATE_COMPLETE` stack may not deploy on AWS.** Floci stubs resource types it doesn't support (for example `AWS::AmazonMQ::Broker`, `AWS::ElastiCache::ReplicationGroup`, `AWS::Glue::*`): the stack succeeds but nothing is created. The stack page marks them **Stubbed by Floci**.
- A `Ref` to an undeclared parameter becomes a literal string; `OnFailure`, `DisableRollback` and `RetainResources` are ignored.
- **CDK Node custom resources** (`autoDeleteObjects`, `BucketDeployment`, `AwsCustomResource`, `logRetention`) fail with `ECONNREFUSED …:443` unless Floci runs with TLS: `FLOCI_TLS_ENABLED=true docker compose up -d`. URLs Floci returns then use `https://` with a self-signed certificate.
- Deleting a stack's resource by hand leaves the stack `CREATE_COMPLETE`, and `DeleteStack` can then end in `DELETE_FAILED`. A bucket that still has objects does the same. See [Troubleshooting](./troubleshooting#a-stack-ends-in-delete-failed).
- The **Stack: X** link on a resource page can take up to 30 seconds to appear after a deploy, and is slow to build with hundreds of stacks.

## Compute

- **EC2** instances are containers, not VMs. After a Floci restart they still show **Running** while their containers are stopped: Stop, then Start. User data runs, but its output is only in Floci's logs, and it doesn't run again after a restart. Terminated instances stay in the list. Floci publishes each instance's SSH port on all interfaces (`0.0.0.0`), so other machines on your network can reach it.
- **ECS:** Floci forgets running standalone tasks and every stopped task when it restarts (clusters, task definitions and services stay). Deleting a service doesn't stop its tasks: scale to 0 first. Fargate task ports aren't published to your machine.
- **Lambda:** Floci creates an `awslambda-<region>-tasks` bucket with the first function; it shows in the S3 bucket list.

## Databases

- **RDS:** the endpoint Floci returns only works from Lambda and containers in the same compose; from your machine use `localhost:<port>` (the database page shows both). MySQL needs a few more seconds after **Available** before it accepts logins. Deleting a database leaves its Docker volume.
- **DocumentDB:** clusters have no port on your machine; use the `socat` command on the Connectivity tab. A Floci restart deletes the MongoDB container while the cluster still shows `available`: delete and recreate it. Snapshots, stop, start and reboot are not supported.
- **ElastiCache:** "Created" and node status show "—" (Floci doesn't return them).

## Messaging and events

- **SNS email and SMS subscriptions never deliver** (they stay pending), so the console offers SQS, Lambda and HTTP(S) subscriptions only. To test messages to people, publish straight to a phone number (it shows up in **SNS › Text messaging (SMS)**, which can only be cleared all at once) or send email with SES (it shows up in the SES mailbox).
- **SES** configuration sets send events to the default event bus only (as on AWS): catch them with a rule on `default` for source `aws.ses`.
- **Kinesis:** Floci keeps a deleted stream's Lambda triggers (they show as "(not found)"), and accepts stream names AWS rejects (the form checks them).
- **EventBridge** patterns with `numeric`, `wildcard` or array values never match. Kinesis and CloudWatch Logs targets are accepted but never receive events.
- **Amazon MQ:** reboot reports success without restarting the broker. Floci publishes the RabbitMQ ports on all interfaces (`0.0.0.0`). A Floci restart removes the RabbitMQ container while the broker still shows **Running**: delete and recreate the broker.

## Integration services

- **API Gateway:** a WebSocket route returns the Lambda's reply only when it is two-way, and once on it can't be turned off (delete and recreate the route). Deleting a resource leaves its children behind, so the console deletes leaf resources only. The user pool of a Cognito authorizer can't be changed after creation: create a new authorizer. API Gateway is checked on Floci 2.4.0 only.
- **AppSync:** no subscriptions, resolver testing, caching, merged or event APIs; HTTP data sources fail at query time. Resolver code is checked when a query runs, not when saved. The first query starts two helper containers that publish ports on `0.0.0.0` and keep running; stop them by hand when you're done.
- **Step Functions:** `Wait` and `Retry` are cut at 30 seconds. A Distributed Map shows as one row. Most `aws-sdk:*` task integrations fail with `Unsupported resource`: call a Lambda function that uses the SDK instead. Executions of a deleted state machine come back if you recreate it with the same name.

## CloudFront

- Distributions are served for real but never cached: invalidations complete at once, and every distribution is reported as deployed (the console shows only Enabled / Disabled).
- Local URLs (`*.cloudfront.localhost.floci.io`) need DNS, so they don't work offline, and containers in the compose can't resolve them.
- A custom origin on your machine needs `FLOCI_SERVICES_CLOUDFRONT_ALLOWED_PRIVATE_ORIGIN_HOSTS` ([Configuration](./configuration#cloudfront-origins-on-your-machine)). An S3 website endpoint used as a custom origin is fetched from real AWS.

## CloudWatch Logs

- No metrics or alarms. Step Functions and API Gateway write no logs.
- Floci keeps at most 20,000 log events per account.

## Keys and parameters

- **KMS:** Floci accepts a 6 or 31-day deletion window and duplicate alias names (the console blocks both), and **Cancel deletion** leaves the key Enabled (AWS: Disabled).
- **SSM:** Floci returns `SecureString` values in plain text even without decryption; the console hides them until you show them.
