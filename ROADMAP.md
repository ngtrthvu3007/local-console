# Roadmap

Local Console is built on top of [Floci](https://github.com/floci-io/floci): what it can show and change depends on what Floci emulates. It focuses on the services developers touch most while coding locally, and on the links between them that make a full flow work (for example S3 → SNS → SQS → Lambda).

This roadmap shows where the project is heading, not a commitment. Plans may change as local emulators evolve and as we hear from users.

## Available today

| Area                          | Services                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Compute                       | [Lambda](https://ngtrthvu3007.github.io/local-console/services/lambda), [EC2](https://ngtrthvu3007.github.io/local-console/services/ec2), [ECS](https://ngtrthvu3007.github.io/local-console/services/ecs)                                                                                                                                                                                                                                                                                                                                                                                               |
| Storage & databases           | [S3](https://ngtrthvu3007.github.io/local-console/services/s3), [DynamoDB](https://ngtrthvu3007.github.io/local-console/services/dynamodb), [RDS](https://ngtrthvu3007.github.io/local-console/services/rds), [DocumentDB](https://ngtrthvu3007.github.io/local-console/services/docdb), [ElastiCache](https://ngtrthvu3007.github.io/local-console/services/elasticache)                                                                                                                                                                                                                                |
| Networking & content delivery | [CloudFront](https://ngtrthvu3007.github.io/local-console/services/cloudfront), [API Gateway](https://ngtrthvu3007.github.io/local-console/services/apigateway)                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Messaging & integration       | [SQS](https://ngtrthvu3007.github.io/local-console/services/sqs), [SNS](https://ngtrthvu3007.github.io/local-console/services/sns), [Kinesis](https://ngtrthvu3007.github.io/local-console/services/kinesis), [EventBridge](https://ngtrthvu3007.github.io/local-console/services/eventbridge), [AppSync](https://ngtrthvu3007.github.io/local-console/services/appsync), [Step Functions](https://ngtrthvu3007.github.io/local-console/services/stepfunctions), [Amazon MQ](https://ngtrthvu3007.github.io/local-console/services/mq), [SES](https://ngtrthvu3007.github.io/local-console/services/ses) |
| Security & identity           | [Cognito](https://ngtrthvu3007.github.io/local-console/services/cognito), [Secrets Manager](https://ngtrthvu3007.github.io/local-console/services/secretsmanager), [KMS](https://ngtrthvu3007.github.io/local-console/services/kms)                                                                                                                                                                                                                                                                                                                                                                      |
| Management                    | [CloudFormation](https://ngtrthvu3007.github.io/local-console/services/cloudformation), [CloudWatch Logs](https://ngtrthvu3007.github.io/local-console/services/logs), [SSM Parameter Store](https://ngtrthvu3007.github.io/local-console/services/ssm), [Terraform & OpenTofu state](https://ngtrthvu3007.github.io/local-console/guide/terraform)                                                                                                                                                                                                                                                      |
| MCP server                    | [Floci status and every service above](https://ngtrthvu3007.github.io/local-console/guide/mcp)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

## Next

What we plan to work on next, in no fixed order.

- **Stay on the Floci you trust**: pick the Floci version you run, and the console and MCP server adapt to it. A new console version won't mean upgrading Floci right away.
- **A faster Home and sidebar**: pin the services you use most, and go back to the page you had open.
- **Help panels for every service**, with common tasks step by step and how to turn on its MCP tools.
- **Safer edits**: a warning before a CloudFormation stack takes over a resource you already have, and binary values in ElastiCache kept intact.
- **More to work with**: search across resources, testing HTTP APIs from the API Gateway page, EventBridge input transformers and dead-letter queues.

## Researching

Ideas we're exploring. Any of them may change shape or be dropped.

- **Bedrock:** let an app call the Bedrock API locally and have the answer come from the AI agent you already use on your machine, so you can test prompts and tool loops end to end without touching AWS.
- **Sending a test email from SES**, to check templates and configuration set events without app code.
- **More ECS options**, such as the EC2 launch type and ECS Exec.

## Waiting for emulators to mature

AWS recently released its own local emulator, [AWS Emulator](https://docs.aws.amazon.com/emulator/). It is promising but still early and has open issues, so we're waiting for it to become more stable before deciding whether and how Local Console should support it.

Some features also wait on Floci emulating them more fully:

- **Athena**: common query functions and table DDL don't behave like AWS yet.
- **CloudWatch metrics, alarms and Logs Insights**: Floci produces metrics for SQS only.
- **AppSync subscriptions and resolver testing**: not emulated yet.
- **SNS email and SMS subscriptions**: not delivered yet.

## Have an idea?

Don't hesitate to [open an issue](https://github.com/ngtrthvu3007/local-console/issues) and tell us what you'd use, or 👍 an existing one. Use cases from real projects help us decide what comes next.
