---
description: "Local Console has a page for 26 services, grouped much like the AWS Console. Each page shows what's in Floci and lets you change it with the same forms and rules as AWS. When Floci behaves differently from AWS, the page tells you."
---

# Services

Local Console has a page for 26 services, grouped much like the AWS Console. Each page shows what's in Floci and lets you change it with the same forms and rules as AWS. When Floci behaves differently from AWS, the page tells you. Amazon Bedrock is the exception: it comes from the optional [AI service](../guide/ai.md), not from Floci.

![Console Home](/images/home.png)

## Across the console

- 🔗 **Wired like AWS.** S3 notifications, Lambda triggers and SNS fan-out link from one resource to the next, with stacks, logs and Terraform state.
- 🔍 **Search** services and your resources by name from the top bar (press `/`).

More in [Using the console](../guide/console.md).

## Compute

|                                 | Service                   | What you can do                                                              |
| ------------------------------- | ------------------------- | ---------------------------------------------------------------------------- |
| ![](/icons/services/lambda.svg) | [AWS Lambda](./lambda.md) | Create functions, edit code in the browser, test events, logs, triggers      |
| ![](/icons/services/ec2.svg)    | [Amazon EC2](./ec2.md)    | Instances as real containers: launch with user data, stop, start, reboot     |
| ![](/icons/services/ecs.svg)    | [Amazon ECS](./ecs.md)    | Clusters, task definitions, services, Fargate tasks with exit codes and logs |

## Storage & databases

|                                      | Service                                | What you can do                                                                |
| ------------------------------------ | -------------------------------------- | ------------------------------------------------------------------------------ |
| ![](/icons/services/s3.svg)          | [Amazon S3](./s3.md)                   | Buckets and objects: upload, preview, versions, pre-signed URLs, notifications |
| ![](/icons/services/s3vectors.svg)   | [Amazon S3 Vectors](./s3vectors.md)    | Vector buckets and indexes: browse vectors, find similar ones                  |
| ![](/icons/services/dynamodb.svg)    | [Amazon DynamoDB](./dynamodb.md)       | Tables and indexes, scan and query, edit items as JSON, TTL, streams           |
| ![](/icons/services/rds.svg)         | [Amazon RDS](./rds.md)                 | Real PostgreSQL and MySQL databases you can connect to from your machine       |
| ![](/icons/services/docdb.svg)       | [Amazon DocumentDB](./docdb.md)        | Real MongoDB clusters, connection strings, open them in Compass                |
| ![](/icons/services/elasticache.svg) | [Amazon ElastiCache](./elasticache.md) | Valkey / Redis OSS clusters: endpoints, browse and edit keys                   |

## Networking & content delivery

|                                     | Service                               | What you can do                                                                |
| ----------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------ |
| ![](/icons/services/cloudfront.svg) | [Amazon CloudFront](./cloudfront.md)  | Distributions in front of S3 at a local URL, origins, behaviors, invalidations |
| ![](/icons/services/apigateway.svg) | [Amazon API Gateway](./apigateway.md) | REST, HTTP and WebSocket APIs: routes, integrations, authorizers, test calls   |

## Messaging & integration

|                                        | Service                                     | What you can do                                                |
| -------------------------------------- | ------------------------------------------- | -------------------------------------------------------------- |
| ![](/icons/services/sqs.svg)           | [Amazon SQS](./sqs.md)                      | Peek, send and poll messages, dead-letter queues and redrive   |
| ![](/icons/services/sns.svg)           | [Amazon SNS](./sns.md)                      | Topics, subscriptions with filter policies, publish, SMS inbox |
| ![](/icons/services/kinesis.svg)       | [Amazon Kinesis Data Streams](./kinesis.md) | Read records by shard, put test records, Lambda triggers       |
| ![](/icons/services/eventbridge.svg)   | [Amazon EventBridge](./eventbridge.md)      | Buses, rules with a pattern tester, Scheduler                  |
| ![](/icons/services/appsync.svg)       | [AWS AppSync](./appsync.md)                 | GraphQL schema, data sources, resolvers, run queries           |
| ![](/icons/services/stepfunctions.svg) | [AWS Step Functions](./stepfunctions.md)    | Start executions, follow every step, see why a step failed     |
| ![](/icons/services/mq.svg)            | [Amazon MQ](./mq.md)                        | RabbitMQ brokers: queues, exchanges, publish and peek messages |
| ![](/icons/services/ses.svg)           | [Amazon SES](./ses.md)                      | Mailbox of every email your app sent, identities, templates    |

## Security & identity

|                                         | Service                                    | What you can do                                                 |
| --------------------------------------- | ------------------------------------------ | --------------------------------------------------------------- |
| ![](/icons/services/cognito.svg)        | [Amazon Cognito](./cognito.md)             | User pools, users, groups, app clients, test sign-in, hosted UI |
| ![](/icons/services/secretsmanager.svg) | [AWS Secrets Manager](./secretsmanager.md) | Secrets, values, rotation with a Lambda function                |
| ![](/icons/services/kms.svg)            | [AWS KMS](./kms.md)                        | Keys and aliases, try encrypt / decrypt, sign / verify, HMAC    |

## Management

|                                         | Service                                         | What you can do                                           |
| --------------------------------------- | ----------------------------------------------- | --------------------------------------------------------- |
| ![](/icons/services/cloudformation.svg) | [AWS CloudFormation](./cloudformation.md)       | Stacks from CDK or SAM: events, resources, outputs, stubs |
| ![](/icons/services/logs.svg)           | [Amazon CloudWatch Logs](./logs.md)             | Log groups of every service, search, subscription filters |
| ![](/icons/services/ssm.svg)            | [AWS Systems Manager Parameter Store](./ssm.md) | String, StringList and SecureString parameters            |

## AI

|                                  | Service                          | What you can do                                           |
| -------------------------------- | -------------------------------- | --------------------------------------------------------- |
| ![](/icons/services/bedrock.svg) | [Amazon Bedrock](../guide/ai.md) | `Converse` with stub answers from the optional AI service |
