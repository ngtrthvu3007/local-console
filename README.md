# ☁️ Local Console

**The AWS Console for your local AWS.** A web UI and MCP server for [Floci](https://github.com/floci-io/floci), the open-source local AWS cloud emulator. See and change what your app does against it: the emails it sent, the messages in a queue, the items in a table, the logs of the function that just ran.

[![Image](https://img.shields.io/badge/ghcr.io-local--console-2496ed?logo=docker&logoColor=white)](https://github.com/ngtrthvu3007/local-console/pkgs/container/local-console)
[![Floci 2.4.0](https://img.shields.io/badge/Floci-2.4.0-ff9900)](https://github.com/floci-io/floci)
[![Cloudscape](https://img.shields.io/badge/UI-Cloudscape-0972d3)](https://cloudscape.design)
[![Docs](https://img.shields.io/badge/docs-online-3c8772)](https://ngtrthvu3007.github.io/local-console/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

![Console Home](docs/public/images/home.png)

| 📧 SES mailbox                             | 🪣 S3 objects                           | λ Lambda code                                     |
| ------------------------------------------ | --------------------------------------- | ------------------------------------------------- |
| ![SES mailbox](docs/public/images/ses.png) | ![S3 bucket](docs/public/images/s3.png) | ![Lambda function](docs/public/images/lambda.png) |

▶️ [Watch the short demo](https://ngtrthvu3007.github.io/local-console/guide/getting-started#see-it-in-action)

## 💡 Why

Floci emulates AWS on your machine, but on its own you only have the AWS CLI to look inside. While coding you want quick answers: _Did sign-up send the email? What is in that queue? Why didn't the upload trigger my function?_ Local Console answers them in a click, with the [Cloudscape](https://cloudscape.design) look of the real AWS Console.

- 🆓 Your app keeps using the normal AWS SDK. Nothing goes to AWS, nothing costs money, no real credentials.
- 🧪 Error paths are easy to try: failed messages, dead-letter queues, bounced emails, broken triggers.
- 🤖 The same actions are available to your coding assistant through MCP.

## ✨ Features

|     | Service                                                                                 | What you can do                                                                                      |
| --- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 🪣  | [S3](https://ngtrthvu3007.github.io/local-console/services/s3)                          | Buckets, folders, objects: upload, preview, versions, pre-signed URLs, CORS, policy, notifications   |
| λ   | [Lambda](https://ngtrthvu3007.github.io/local-console/services/lambda)                  | Create functions, edit code in the browser, test events, logs, triggers, async destinations          |
| 🚪  | [API Gateway](https://ngtrthvu3007.github.io/local-console/services/apigateway)         | REST, HTTP and WebSocket APIs: routes, Lambda / HTTP integrations, authorizers, stages, test calls   |
| 🖥️  | [EC2](https://ngtrthvu3007.github.io/local-console/services/ec2)                        | Instances as real containers: launch with user data, stop / start / reboot / terminate               |
| 📦  | [ECS](https://ngtrthvu3007.github.io/local-console/services/ecs)                        | Clusters, task definitions, services, Fargate tasks as real containers with exit codes and logs      |
| 🗄️  | [DynamoDB](https://ngtrthvu3007.github.io/local-console/services/dynamodb)              | Tables and indexes, scan and query, edit items as JSON, import / export, TTL, streams                |
| 🐘  | [RDS](https://ngtrthvu3007.github.io/local-console/services/rds)                        | Real PostgreSQL and MySQL databases you can connect to from your machine                             |
| 🍃  | [DocumentDB](https://ngtrthvu3007.github.io/local-console/services/docdb)               | Real MongoDB clusters, connection strings, a ready command to open them in Compass or mongosh        |
| 🌐  | [CloudFront](https://ngtrthvu3007.github.io/local-console/services/cloudfront)          | Distributions in front of S3, served at a local URL, extra origins and behaviors, invalidations      |
| 📬  | [SQS](https://ngtrthvu3007.github.io/local-console/services/sqs)                        | Standard and FIFO queues, peek without consuming, send and poll, dead-letter queues and redrive      |
| 📣  | [SNS](https://ngtrthvu3007.github.io/local-console/services/sns)                        | Topics, SQS / Lambda / HTTP subscriptions with filter policies, publish, SMS inbox                   |
| 🌊  | [Kinesis](https://ngtrthvu3007.github.io/local-console/services/kinesis)                | Streams, read records by shard, put test records, Lambda triggers                                    |
| 📅  | [EventBridge](https://ngtrthvu3007.github.io/local-console/services/eventbridge)        | Buses, send events, rules with a pattern tester, Scheduler (one-time, rate, cron)                    |
| 🕸️  | [AppSync](https://ngtrthvu3007.github.io/local-console/services/appsync)                | GraphQL APIs: schema, DynamoDB / Lambda data sources, JS or VTL resolvers, run queries               |
| 🔀  | [Step Functions](https://ngtrthvu3007.github.io/local-console/services/stepfunctions)   | State machines, start executions, follow every step, see why a step failed                           |
| 📚  | [CloudFormation](https://ngtrthvu3007.github.io/local-console/services/cloudformation)  | Stacks from CDK or SAM: events, resources, outputs, resources Floci stubbed                          |
| 📜  | [CloudWatch Logs](https://ngtrthvu3007.github.io/local-console/services/logs)           | Log groups of every service, search with filter patterns, auto refresh, subscription filters         |
| ⚡  | [ElastiCache](https://ngtrthvu3007.github.io/local-console/services/elasticache)        | Valkey / Redis OSS clusters: endpoints, browse and edit keys                                         |
| 🐇  | [Amazon MQ](https://ngtrthvu3007.github.io/local-console/services/mq)                   | RabbitMQ brokers: queues and exchanges, publish and peek messages                                    |
| ✉️  | [SES](https://ngtrthvu3007.github.io/local-console/services/ses)                        | Mailbox of every email your app sent, identities, templates, configuration sets                      |
| 🔐  | [Cognito](https://ngtrthvu3007.github.io/local-console/services/cognito)                | User pools, users, groups, app clients, test sign-in with decoded tokens, Lambda triggers, hosted UI |
| 🔑  | [Secrets Manager](https://ngtrthvu3007.github.io/local-console/services/secretsmanager) | Plaintext or key / value secrets, rotation with a Lambda function                                    |
| 🗝️  | [KMS](https://ngtrthvu3007.github.io/local-console/services/kms)                        | Keys and aliases, try encrypt / decrypt, sign / verify, HMAC                                         |
| 🧾  | [SSM Parameter Store](https://ngtrthvu3007.github.io/local-console/services/ssm)        | String, StringList and SecureString parameters                                                       |

Across the console: 🔗 resources link to each other like on AWS · 🔍 search services with `/` · 🔌 copy-paste settings and Node.js / Python code to connect your app · 🧹 reset all data in one click · 🌗 light and dark mode.

Full tour: **[Services](https://ngtrthvu3007.github.io/local-console/services/)**.

## 🚀 Quick start

Requires [Docker](https://docs.docker.com/get-started/get-docker/). Save as `docker-compose.yml`:

```yaml
services:
  floci:
    image: floci/floci:2.4.0
    ports: ["127.0.0.1:4566:4566", "127.0.0.1:6379-6399:6379-6399", "127.0.0.1:7001-7099:7001-7099"]
    environment:
      FLOCI_SERVICES_UI_ENABLED: "false"
      FLOCI_STORAGE_MODE: hybrid # keep data across restarts
      FLOCI_HOSTNAME: localhost.floci.io
      FLOCI_SERVICES_EC2_VPC_NETWORKS_ENABLED: "false"
    extra_hosts: ["host.docker.internal:host-gateway"]
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock # Lambda, Redis, RabbitMQ, database containers
      - floci-data:/app/data
    networks:
      default:
        aliases: [localhost.floci.io]

  console:
    image: ghcr.io/ngtrthvu3007/local-console:latest
    ports: ["127.0.0.1:3701:3701"]
    environment:
      AWS_ENDPOINT_URL: http://localhost.floci.io:4566
      AWS_REGION: ${AWS_REGION:-ap-southeast-1} # same region as your app
    depends_on: [floci]

volumes:
  floci-data:
```

```bash
docker compose up -d
```

- 🖥️ Console: **<http://localhost:3701>**
- 🔌 Point your app at Floci: `AWS_ENDPOINT_URL=http://localhost:4566` (Console Home shows the full settings)

More: [Getting started](https://ngtrthvu3007.github.io/local-console/guide/getting-started) · [Configuration](https://ngtrthvu3007.github.io/local-console/guide/configuration).

## 🤖 MCP server

The console is also an MCP server at `http://localhost:3701/mcp` (Streamable HTTP, no token).

Ask your assistant things like:

- _"Create a FIFO queue `orders.fifo`"_
- _"Show the last email sent to `a@example.com`"_

Most clients take this config:

```json
{
  "mcpServers": {
    "local-console": {
      "url": "http://localhost:3701/mcp"
    }
  }
}
```

Tools cover Floci status, SQS and SES. Add `?read_only=true` to only read.

Details: **[MCP guide](https://ngtrthvu3007.github.io/local-console/guide/mcp)**.

## ⚠️ For local development only

No authentication, no IAM. The console only answers requests addressed to `localhost`; keep its port on `127.0.0.1`. It shows what Floci supports, see [Known limitations](https://ngtrthvu3007.github.io/local-console/guide/limitations).

## 🔗 Links

- 📖 [Documentation](https://ngtrthvu3007.github.io/local-console/)
- 🛠️ [Troubleshooting](https://ngtrthvu3007.github.io/local-console/guide/troubleshooting)
- 📣 [Announcements](https://ngtrthvu3007.github.io/local-console/announcements): releases and supported Floci versions
- 🗺️ [Roadmap](https://ngtrthvu3007.github.io/local-console/roadmap): where the project is heading, shaped by your feedback
- 🐛 [Issues](https://github.com/ngtrthvu3007/local-console/issues): bug reports and feature requests

## 🤝 Contributing

**We only accept issues for now — pull requests are not accepted yet.** [Report a bug or suggest a feature](https://github.com/ngtrthvu3007/local-console/issues/new/choose); see [CONTRIBUTING.md](CONTRIBUTING.md).

## 📄 License

[MIT](LICENSE) © Local Console contributors

Built with [Floci](https://github.com/floci-io/floci) · [Cloudscape](https://cloudscape.design) · [AWS SDK for JavaScript v3](https://github.com/aws/aws-sdk-js-v3) · [Tabler Icons](https://tabler.io/icons) · [React](https://react.dev)
