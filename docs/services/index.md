---
description: "Local Console has a page for 24 services, grouped the same way as in the AWS Console. Each page shows what's in Floci and lets you change it with the same forms and rules as AWS. When Floci behaves differently from AWS, the page tells you."
---

# Services

Local Console has a page for 24 services, grouped the same way as in the AWS Console. Each page shows what's in Floci and lets you change it with the same forms and rules as AWS. When Floci behaves differently from AWS, the page tells you.

![Console Home](/images/home.png)

## Across the console

- 🔗 **Wired like AWS.** S3 notifications → Lambda / SQS / SNS, queue and stream triggers for Lambda, SNS fan-out. Queues, topics and functions list what sends to them. References to deleted resources show as "(not found)" instead of failing silently.
- 📚 **Stack links.** Resource pages say which CloudFormation stack made them.
- 📜 **Logs everywhere.** Service pages that write logs link to CloudWatch Logs, and back.
- 🏗️ **Terraform state.** The **Terraform** page lists the states in your S3 buckets, with links from their resources to these pages. See [Terraform & OpenTofu](../guide/terraform).
- 🧩 **Code samples.** Resource pages have a **Connect** card with Node.js (AWS SDK v3) and Python (boto3) code to copy, with the resource's name, URL or ARN already filled in.
- 🔍 **Search** services and your resources by name from the top bar (press `/`).
- 🌗 **Light and dark mode** (follows your system); works on phones and tablets.

## Compute

|                                 | Service                | What you can do                                                              |
| ------------------------------- | ---------------------- | ---------------------------------------------------------------------------- |
| ![](/icons/services/lambda.svg) | [AWS Lambda](./lambda) | Create functions, edit code in the browser, test events, logs, triggers      |
| ![](/icons/services/ec2.svg)    | [Amazon EC2](./ec2)    | Instances as real containers: launch with user data, stop, start, reboot     |
| ![](/icons/services/ecs.svg)    | [Amazon ECS](./ecs)    | Clusters, task definitions, services, Fargate tasks with exit codes and logs |

## Storage & databases

|                                      | Service                             | What you can do                                                                |
| ------------------------------------ | ----------------------------------- | ------------------------------------------------------------------------------ |
| ![](/icons/services/s3.svg)          | [Amazon S3](./s3)                   | Buckets and objects: upload, preview, versions, pre-signed URLs, notifications |
| ![](/icons/services/dynamodb.svg)    | [Amazon DynamoDB](./dynamodb)       | Tables and indexes, scan and query, edit items as JSON, TTL, streams           |
| ![](/icons/services/rds.svg)         | [Amazon RDS](./rds)                 | Real PostgreSQL and MySQL databases you can connect to from your machine       |
| ![](/icons/services/docdb.svg)       | [Amazon DocumentDB](./docdb)        | Real MongoDB clusters, connection strings, open them in Compass                |
| ![](/icons/services/elasticache.svg) | [Amazon ElastiCache](./elasticache) | Valkey / Redis OSS clusters: endpoints, browse and edit keys                   |

## Networking & content delivery

|                                     | Service                            | What you can do                                                                |
| ----------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------ |
| ![](/icons/services/cloudfront.svg) | [Amazon CloudFront](./cloudfront)  | Distributions in front of S3 at a local URL, origins, behaviors, invalidations |
| ![](/icons/services/apigateway.svg) | [Amazon API Gateway](./apigateway) | REST, HTTP and WebSocket APIs: routes, integrations, authorizers, test calls   |

## Messaging & integration

|                                        | Service                                  | What you can do                                                |
| -------------------------------------- | ---------------------------------------- | -------------------------------------------------------------- |
| ![](/icons/services/sqs.svg)           | [Amazon SQS](./sqs)                      | Peek, send and poll messages, dead-letter queues and redrive   |
| ![](/icons/services/sns.svg)           | [Amazon SNS](./sns)                      | Topics, subscriptions with filter policies, publish, SMS inbox |
| ![](/icons/services/kinesis.svg)       | [Amazon Kinesis Data Streams](./kinesis) | Read records by shard, put test records, Lambda triggers       |
| ![](/icons/services/eventbridge.svg)   | [Amazon EventBridge](./eventbridge)      | Buses, rules with a pattern tester, Scheduler                  |
| ![](/icons/services/appsync.svg)       | [AWS AppSync](./appsync)                 | GraphQL schema, data sources, resolvers, run queries           |
| ![](/icons/services/stepfunctions.svg) | [AWS Step Functions](./stepfunctions)    | Start executions, follow every step, see why a step failed     |
| ![](/icons/services/mq.svg)            | [Amazon MQ](./mq)                        | RabbitMQ brokers: queues, exchanges, publish and peek messages |
| ![](/icons/services/ses.svg)           | [Amazon SES](./ses)                      | Mailbox of every email your app sent, identities, templates    |

## Security & identity

|                                         | Service                                 | What you can do                                                 |
| --------------------------------------- | --------------------------------------- | --------------------------------------------------------------- |
| ![](/icons/services/cognito.svg)        | [Amazon Cognito](./cognito)             | User pools, users, groups, app clients, test sign-in, hosted UI |
| ![](/icons/services/secretsmanager.svg) | [AWS Secrets Manager](./secretsmanager) | Secrets, values, rotation with a Lambda function                |
| ![](/icons/services/kms.svg)            | [AWS KMS](./kms)                        | Keys and aliases, try encrypt / decrypt, sign / verify, HMAC    |

## Management

|                                         | Service                                      | What you can do                                           |
| --------------------------------------- | -------------------------------------------- | --------------------------------------------------------- |
| ![](/icons/services/cloudformation.svg) | [AWS CloudFormation](./cloudformation)       | Stacks from CDK or SAM: events, resources, outputs, stubs |
| ![](/icons/services/logs.svg)           | [Amazon CloudWatch Logs](./logs)             | Log groups of every service, search, subscription filters |
| ![](/icons/services/ssm.svg)            | [AWS Systems Manager Parameter Store](./ssm) | String, StringList and SecureString parameters            |
