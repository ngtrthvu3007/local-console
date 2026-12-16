---
description: "Local Console shows what Floci does, so most limits below come from Floci itself. Everything here was checked against **Floci 2.6.0**, and other versions may behave differently. When Floci differs from AWS, the console usually tells you on the page, blocks settings AWS would reject, or offers a fix. This page covers what affects the whole console; each service's own limits are on its page. Hitting an error? Troubleshooting explains how to fix it."
---

# Known limitations

Local Console shows what Floci does, so most limits below come from Floci itself. Everything here was checked against **Floci 2.6.0**, and other versions may behave differently. When Floci differs from AWS, the console usually tells you on the page, blocks settings AWS would reject, or offers a fix. This page covers what affects the whole console. Each service's own limits are on its page; the [table below](#by-service) lists the one to know first. Hitting an error? [Troubleshooting](./troubleshooting) explains how to fix it.

## Local development only

- There's no sign-in and no IAM. Floci doesn't check permissions either.
- The API (`/api`), the AWS proxy (`/aws`) and the MCP server (`/mcp`) only answer requests addressed to `localhost`, `127.0.0.1` or `[::1]`, and reject calls from other websites, which also can't embed the console in a frame. Keep its port published on `127.0.0.1` and never expose it on a network.
- The console doesn't protect Floci's own port (`4566`).
- Floci publishes some ports on all interfaces (`0.0.0.0`): the SSH port of EC2 instances, the RabbitMQ ports of Amazon MQ brokers and the ports of AppSync's helper containers. Other machines on your network can reach them.
- If Floci doesn't emulate a service or option, you won't find it in the console either.

## Across services

- **Deleting a resource doesn't clean up references to it.** A deleted function, queue or topic leaves S3 notifications, SNS subscriptions and Lambda triggers pointing at it. The console marks them "(not found)" and offers to remove the broken rules and triggers. Careful with dead-letter queues: deleting one drops the source queue's failed messages for good.
- **Floci accepts some settings AWS rejects** (overlapping S3 notification filters, duplicate triggers, standard topic → FIFO queue…). The console blocks them, but resources you create with the CLI or IaC can still end up with them.
- **Linked KMS keys are stored but not enforced:** resources keep working after their key is disabled.
- **Other senders** on queue, topic and function pages scans every bucket, function and SES configuration set when the page opens, so it gets slow once you have hundreds of them.
- **Recently visited services** and the color mode are kept in your browser, so a private window starts empty.
- **Reset data** leaves ElastiCache, Amazon MQ and RDS containers running with no record left. Run `docker compose restart floci` afterwards. Until you do, a new RDS database ends Failed (port `7001` is taken), and a cache you create again can get a new port (6380…), so give your Redis client a timeout.

## CloudFormation and CDK

- **A `CREATE_COMPLETE` stack may not deploy on AWS.** Floci stubs resource types it doesn't support (for example `AWS::AmazonMQ::Broker`, `AWS::Glue::*`), so the stack succeeds but nothing is created for them. Look for **Stubbed by Floci** on the stack page.
- **CDK Node custom resources** (`autoDeleteObjects`, `BucketDeployment`, `AwsCustomResource`, `logRetention`) fail with `ECONNREFUSED …:443` unless Floci runs with TLS. Start it with `FLOCI_TLS_ENABLED=true docker compose up -d`; URLs Floci returns then use `https://` with a self-signed certificate.
- Deleting a stack's resource by hand, or leaving objects in one of its buckets, can make `DeleteStack` end in `DELETE_FAILED`. See [Troubleshooting](./troubleshooting#a-stack-ends-in-delete-failed).
- **A template can take over what already exists.** If a queue, topic, table or Lambda function has the name in your template, Floci adds it to the stack and deletes it, with its data, when the stack fails or is deleted. Use names that are free.
- The **Stack: X** link on a resource page can take up to 30 seconds to appear after a deploy, and it's slow to build when you have hundreds of stacks.

More on the [CloudFormation page](../services/cloudformation#limitations).

## By service

| Service                                                        | What to know first                                                                                                                 |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| [Lambda](../services/lambda#limitations)                       | The first invoke downloads the runtime image, so it's slow and fails offline.                                                      |
| [EC2](../services/ec2#limitations)                             | Instances are containers, not VMs. After a Floci restart, stop and start them to bring them back.                                  |
| [ECS](../services/ecs#limitations)                             | Floci forgets standalone and stopped tasks when it restarts, and Fargate task ports aren't published.                              |
| [S3](../services/s3#limitations)                               | Use path-style addressing: bucket subdomains don't reach Floci from other containers.                                              |
| [DynamoDB](../services/dynamodb#limitations)                   | Expired TTL items go away within 60 seconds, and the console only adds indexes when you create the table.                          |
| [RDS](../services/rds#limitations)                             | From your machine, connect to `localhost:<port>`, not to the endpoint Floci returns.                                               |
| [DocumentDB](../services/docdb#limitations)                    | Clusters have no port on your machine: use the forward command on the **Connectivity** tab.                                        |
| [ElastiCache](../services/elasticache#limitations)             | Floci always runs Valkey 8 and clears the data when it restarts.                                                                   |
| [CloudFront](../services/cloudfront#limitations)               | Nothing is cached, and local URLs need DNS, so they don't work offline.                                                            |
| [API Gateway](../services/apigateway#limitations)              | Call the local URL from the **Stages** tab. Deployments have no effect.                                                            |
| [SQS](../services/sqs#limitations)                             | Deleting a dead-letter queue drops the source queue's failed messages for good.                                                    |
| [SNS](../services/sns#limitations)                             | Email and SMS subscriptions never deliver. Publish straight to a phone number, or send email with SES.                             |
| [Kinesis](../services/kinesis#limitations)                     | Floci keeps a deleted stream's Lambda triggers.                                                                                    |
| [EventBridge](../services/eventbridge#limitations)             | `anything-but` with `wildcard` never matches, and schedules don't deliver to Kinesis.                                              |
| [AppSync](../services/appsync#limitations)                     | No subscriptions, resolver testing or caching. Its helper containers keep running after you delete every API.                      |
| [Step Functions](../services/stepfunctions#limitations)        | `Wait` and `Retry` are cut at 30 seconds, and only some `aws-sdk:*` integrations run.                                              |
| [Amazon MQ](../services/mq#limitations)                        | **Reboot** reports success without restarting the broker.                                                                          |
| [SES](../services/ses#limitations)                             | Nothing is delivered: every email stays in the mailbox. Domain identities stay pending until their DKIM records exist in Route 53. |
| [Cognito](../services/cognito#limitations)                     | No real email or SMS. Codes land in the SES mailbox and the SNS SMS view.                                                          |
| [Secrets Manager](../services/secretsmanager#limitations)      | A failing rotation function doesn't report an error to the console: check its logs.                                                |
| [KMS](../services/kms#limitations)                             | Key policies aren't enforced, and **Cancel deletion** leaves the key Enabled.                                                      |
| [CloudWatch Logs](../services/logs#limitations)                | No metrics or alarms, and Floci keeps at most 20,000 log events per account.                                                       |
| [Systems Manager Parameter Store](../services/ssm#limitations) | A `SecureString` written before Floci 2.5.0, or with a disabled key, stays in plain text.                                          |
