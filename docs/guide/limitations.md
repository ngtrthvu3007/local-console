---
description: "Local Console shows what Floci does, so most limits here come from Floci. We checked this page against Floci 2.6.0. Notes that changed later name the version, like before 2.8.0; anything else is not checked on newer versions yet. When Floci doesn't act like AWS, the console usually tells you on the page, blocks settings AWS would reject, or offers a fix."
---

# Known limitations

Local Console shows what Floci does, so most limits here come from Floci. We checked this page against **Floci 2.6.0**. Notes that changed later name the version, like "before 2.8.0"; anything else is not checked on newer versions yet. When Floci doesn't act like AWS, the console usually tells you on the page, blocks settings AWS would reject, or offers a fix.

This page is about the whole console. Each service has its own list on its page, and the [table below](#by-service) shows the one to know first. Got an error? Go to [Troubleshooting](./troubleshooting.md).

## Local development only

- There's no sign-in and no IAM, and Floci doesn't check permissions either.
- The API (`/api`), the AWS proxy (`/aws`) and the MCP server (`/mcp`) only answer on `localhost`, `127.0.0.1` or `[::1]`. Other websites can't call them, or show the console in a frame. Keep the port on `127.0.0.1` and never open it to a network.
- The console can't protect Floci's own port (`4566`).
- Floci 2.6.0 publishes the SSH port of EC2 instances, the RabbitMQ ports of Amazon MQ brokers and the ports of AppSync's helper containers on all interfaces (`0.0.0.0`), so other machines on your network can reach them. Use Floci 2.7.0 to keep them on `127.0.0.1`: from 2.7.0 they follow Floci's own port `4566`, which the compose file binds to `127.0.0.1`.
- If Floci doesn't have a service or an option, the console doesn't either.

## Across services

- **Deleting something leaves its links behind.** After you delete a function, queue or topic, S3 notifications, SNS subscriptions and Lambda triggers still point at it. The console marks them "(not found)" and offers to remove the broken rules and triggers. Careful with dead-letter queues: delete one and the source queue's failed messages are gone for good.
- **Floci accepts some settings AWS rejects** (overlapping S3 notification filters, duplicate triggers, standard topic → FIFO queue…). The console blocks them, but the CLI and IaC tools don't, so you can still end up with some.
- **Disabling a KMS key doesn't stop the resources that use it.** Floci remembers which key they use, but they keep working.
- **Finding what sends to a queue, topic or function takes a full search.** The console checks every bucket and function (and more, depending on the page) each time you open that tab. Got hundreds of them? Expect a wait.
- **Recent pages, pinned services** and the appearance are kept in your browser, so a private window starts empty. See [what your browser remembers](./console.md#what-your-browser-remembers).
- **Reset data** forgets your DocumentDB and Amazon MQ containers but leaves them running. Run `docker compose restart floci` afterwards. On Floci before 2.7.0 it also leaves ElastiCache and RDS containers running: until you restart, a new RDS database ends up Failed because port `7001` is taken, and a cache you create again can get a new port (6380…). Give your Redis client a timeout so it doesn't hang on the old one.

## AI service

The [AI service](./ai.md) answers Amazon Bedrock calls with stub text. It doesn't run a model yet.

- `ConverseStream`, `InvokeModel`, `InvokeModelWithResponseStream` and tool use (`toolConfig`) aren't supported: you get a `400 ValidationException`. So do documents, and any other block than `text` and `image`.
- Floci's own Bedrock stub answers `ConverseStream` and `InvokeModel`. So an app that streams from Floci's stub gets a `400` here.
- Web pages can't use the Bedrock API on port `3702`: a request with an `Origin` header gets a `403`. Call it from your app's server or a Lambda function.
- It has no sign-in, so keep port `3702` on `127.0.0.1`.
- There are no MCP tools for Bedrock.

## CloudFormation and CDK

- **A `CREATE_COMPLETE` stack may not deploy on AWS.** When Floci doesn't support a resource type (for example `AWS::AmazonMQ::Broker`, `AWS::Glue::*`), it skips it and says the stack succeeded. Look for **Stubbed by Floci** on the stack page.
- **CDK Node custom resources** (`autoDeleteObjects`, `BucketDeployment`, `AwsCustomResource`, `logRetention`) fail with `ECONNREFUSED …:443` unless Floci runs with TLS. Start it with `FLOCI_TLS_ENABLED=true docker compose up -d`; URLs Floci returns then use `https://` with a self-signed certificate.
- Deleting a stack's resource by hand, or leaving objects in one of its buckets, can make `DeleteStack` end in `DELETE_FAILED`. See [Troubleshooting](./troubleshooting.md#a-stack-ends-in-delete-failed).
- **A template can take over what you already have.** Say your template names a queue, topic, table or Lambda function that exists. Floci adds it to the stack. If the stack then fails, or you delete it, your resource goes too, with its data. Use names that are free. The console and the MCP tool refuse such a template, except names they can't work out, such as `Fn::GetAtt` or `Fn::ImportValue`.
- The **Stack: X** link on a resource page can take up to 30 seconds to show up after a deploy, or longer if you have hundreds of stacks.

More on the [CloudFormation page](../services/cloudformation.md#limitations).

## By service

| Service                                                           | What to know first                                                                                                                 |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| [Lambda](../services/lambda.md#limitations)                       | The first invoke downloads the runtime image, so it's slow and fails offline.                                                      |
| [EC2](../services/ec2.md#limitations)                             | Instances are containers, not VMs. After a Floci restart, stop and start them to bring them back.                                  |
| [ECS](../services/ecs.md#limitations)                             | Floci forgets standalone and stopped tasks when it restarts, and Fargate task ports aren't published.                              |
| [S3](../services/s3.md#limitations)                               | Use path-style addressing: bucket subdomains don't reach Floci from other containers.                                              |
| [S3 Vectors](../services/s3vectors.md#limitations)                | Floci keeps vectors in memory, and it has no limit on search results where AWS stops at 100.                                       |
| [DynamoDB](../services/dynamodb.md#limitations)                   | Expired TTL items go away within 60 seconds, and the console only adds indexes when you create the table.                          |
| [RDS](../services/rds.md#limitations)                             | From your machine, connect to `localhost:<port>`, not to the endpoint Floci returns.                                               |
| [DocumentDB](../services/docdb.md#limitations)                    | Clusters have no port on your machine: use the forward command on the **Connectivity** tab.                                        |
| [ElastiCache](../services/elasticache.md#limitations)             | Floci always runs Valkey 8 and clears the data when it restarts.                                                                   |
| [CloudFront](../services/cloudfront.md#limitations)               | Nothing is cached, and local URLs need DNS, so they don't work offline.                                                            |
| [API Gateway](../services/apigateway.md#limitations)              | Call the local URL from the **Stages** tab. Deployments have no effect.                                                            |
| [SQS](../services/sqs.md#limitations)                             | Deleting a dead-letter queue drops the source queue's failed messages for good.                                                    |
| [SNS](../services/sns.md#limitations)                             | Email and SMS subscriptions never deliver. Publish straight to a phone number, or send email with SES.                             |
| [Kinesis](../services/kinesis.md#limitations)                     | Floci keeps a deleted stream's Lambda triggers.                                                                                    |
| [EventBridge](../services/eventbridge.md#limitations)             | `anything-but` with `wildcard` never matches before Floci 2.7.0, and schedules don't deliver to Kinesis before 2.8.0.              |
| [AppSync](../services/appsync.md#limitations)                     | No subscriptions, resolver testing or caching. Its helper containers keep running after you delete every API.                      |
| [Step Functions](../services/stepfunctions.md#limitations)        | `Wait` and `Retry` are cut at 30 seconds, and only some `aws-sdk:*` integrations run.                                              |
| [Amazon MQ](../services/mq.md#limitations)                        | **Reboot** reports success without restarting the broker.                                                                          |
| [SES](../services/ses.md#limitations)                             | All emails stay in the mailbox. Domains stay pending until Route 53 has their DKIM records. Templates have no conditions or loops. |
| [Cognito](../services/cognito.md#limitations)                     | No real email or SMS. Codes land in the SES mailbox and the SNS SMS view.                                                          |
| [Secrets Manager](../services/secretsmanager.md#limitations)      | A failing rotation function doesn't report an error to the console: check its logs.                                                |
| [KMS](../services/kms.md#limitations)                             | Key policies aren't enforced, and before 2.8.0 **Cancel deletion** enables the key again.                                          |
| [CloudWatch Logs](../services/logs.md#limitations)                | No metrics or alarms, and Floci keeps at most 20,000 log events per account.                                                       |
| [Systems Manager Parameter Store](../services/ssm.md#limitations) | A `SecureString` written before Floci 2.5.0, or with a disabled key, stays in plain text.                                          |
| [Bedrock](./ai.md#what-it-does-today)                             | Answers are stub text, and only `Converse` works.                                                                                  |
