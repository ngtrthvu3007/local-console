# Roadmap

Local Console is built on top of [Floci](https://github.com/floci-io/floci): what it can show and change depends on what Floci emulates. It focuses on the services developers touch most while coding locally, and on the links between them that make a full flow work (for example S3 → SNS → SQS → Lambda).

This roadmap shows where the project is heading, not a commitment. Plans may change as local emulators evolve and as we hear from users.

## ✅ Available today

| Area                          | Services                                                                                                                                                                                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Compute                       | [Lambda](./services/lambda), [EC2](./services/ec2), [ECS](./services/ecs)                                                                                                                                                                        |
| Storage & databases           | [S3](./services/s3), [DynamoDB](./services/dynamodb), [RDS](./services/rds), [DocumentDB](./services/docdb), [ElastiCache](./services/elasticache)                                                                                               |
| Networking & content delivery | [CloudFront](./services/cloudfront), [API Gateway](./services/apigateway)                                                                                                                                                                        |
| Messaging & integration       | [SQS](./services/sqs), [SNS](./services/sns), [Kinesis](./services/kinesis), [EventBridge](./services/eventbridge), [AppSync](./services/appsync), [Step Functions](./services/stepfunctions), [Amazon MQ](./services/mq), [SES](./services/ses) |
| Security & identity           | [Cognito](./services/cognito), [Secrets Manager](./services/secretsmanager), [KMS](./services/kms)                                                                                                                                               |
| Management                    | [CloudFormation](./services/cloudformation), [CloudWatch Logs](./services/logs), [SSM Parameter Store](./services/ssm)                                                                                                                           |
| MCP server                    | [Floci status, SQS, SES](./guide/mcp)                                                                                                                                                                                                            |

## 🚧 In progress

- **MCP tools for more services:** we're extending the [MCP server](./guide/mcp) beyond Floci status, SQS and SES, so a coding assistant can work with the rest of your local AWS too.

## 🔬 Researching

Ideas we're exploring. Any of them may change shape or be dropped.

- **Bedrock:** let an app call the Bedrock API locally and have the answer come from the AI agent you already use on your machine, so you can test prompts and tool loops end to end without touching AWS.
- **Sending a test email from SES**, to check templates and configuration set events without app code.
- **More ECS options**, such as the EC2 launch type and ECS Exec.

## ⏳ Waiting for emulators to mature

AWS recently released its own local emulator, [AWS Emulator](https://docs.aws.amazon.com/emulator/). It is promising but still early and has open issues, so we're waiting for it to become more stable before deciding whether and how Local Console should support it.

Some features also wait on Floci emulating them more fully:

- **Athena**: common query functions and table DDL don't behave like AWS yet.
- **CloudWatch metrics, alarms and Logs Insights**: Floci produces metrics for SQS only.
- **AppSync subscriptions and resolver testing**: not emulated yet.
- **SNS email and SMS subscriptions**: not delivered yet.

## 🙌 Have an idea?

Don't hesitate to [open an issue](https://github.com/ngtrthvu3007/local-console/issues) and tell us what you'd use, or 👍 an existing one. Use cases from real projects help us decide what comes next.
