# <img src="docs/public/logo.svg" width="32" height="32" alt=""> Local Console

**The AWS Console for your local AWS.** A web UI and MCP server to build and test with AWS on your own machine, running on [Floci](https://github.com/floci-io/floci), the open-source local AWS cloud emulator. See and change what your app does: the emails it sent, the messages in a queue, the items in a table, the logs of the function that just ran.

[![Image](https://img.shields.io/badge/ghcr.io-local--console-2496ed?logo=docker&logoColor=white)](https://github.com/ngtrthvu3007/local-console/pkgs/container/local-console)
[![Floci 2.8.0](https://img.shields.io/badge/Floci-2.8.0-ff9900)](https://github.com/floci-io/floci)
[![Cloudscape](https://img.shields.io/badge/UI-Cloudscape-0972d3)](https://cloudscape.design)
[![Docs](https://img.shields.io/badge/docs-online-3c8772)](https://ngtrthvu3007.github.io/local-console/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

![Console Home](docs/public/images/home.png)

| <img src="docs/public/icons/services/ses.svg" width="20" height="20" alt=""> SES mailbox | <img src="docs/public/icons/services/s3.svg" width="20" height="20" alt=""> S3 objects | <img src="docs/public/icons/services/lambda.svg" width="20" height="20" alt=""> Lambda code |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| ![SES mailbox](docs/public/images/ses.png)                                               | ![S3 bucket](docs/public/images/s3.png)                                                | ![Lambda function](docs/public/images/lambda.png)                                           |

▶️ [Watch the short demo](https://ngtrthvu3007.github.io/local-console/guide/getting-started#see-it-in-action)

## Why

Floci emulates AWS on your machine, but on its own you only have the AWS CLI to look inside. While coding you want quick answers: _Did sign-up send the email? What is in that queue? Why didn't the upload trigger my function?_ Local Console answers them in a click, with the [Cloudscape](https://cloudscape.design) look of the real AWS Console.

- 🆓 Your app keeps using the normal AWS SDK. Nothing goes to AWS, nothing costs money, no real credentials.
- 🧪 Error paths are easy to try: failed messages, dead-letter queues, bounced emails, broken triggers.
- 🤖 Your coding assistant can work with your local AWS through MCP too.

## Features

|                                                                                         | Service                                                                                 | What you can do                                                                                      |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| <img src="docs/public/icons/services/s3.svg" width="20" height="20" alt="">             | [S3](https://ngtrthvu3007.github.io/local-console/services/s3)                          | Buckets, folders, objects: upload, preview, versions, pre-signed URLs, CORS, policy, notifications   |
| <img src="docs/public/icons/services/s3vectors.svg" width="20" height="20" alt="">      | [S3 Vectors](https://ngtrthvu3007.github.io/local-console/services/s3vectors)           | Vector buckets and indexes, browse vectors and metadata, find similar ones                           |
| <img src="docs/public/icons/services/lambda.svg" width="20" height="20" alt="">         | [Lambda](https://ngtrthvu3007.github.io/local-console/services/lambda)                  | Create functions, edit code in the browser, test events, logs, triggers, async destinations          |
| <img src="docs/public/icons/services/apigateway.svg" width="20" height="20" alt="">     | [API Gateway](https://ngtrthvu3007.github.io/local-console/services/apigateway)         | REST, HTTP and WebSocket APIs: routes, integrations, authorizers, stages, test REST and HTTP calls   |
| <img src="docs/public/icons/services/ec2.svg" width="20" height="20" alt="">            | [EC2](https://ngtrthvu3007.github.io/local-console/services/ec2)                        | Instances as real containers: launch with user data, stop / start / reboot / terminate               |
| <img src="docs/public/icons/services/ecs.svg" width="20" height="20" alt="">            | [ECS](https://ngtrthvu3007.github.io/local-console/services/ecs)                        | Clusters, task definitions, services, Fargate tasks as real containers with exit codes and logs      |
| <img src="docs/public/icons/services/dynamodb.svg" width="20" height="20" alt="">       | [DynamoDB](https://ngtrthvu3007.github.io/local-console/services/dynamodb)              | Tables and indexes, scan and query, edit items as JSON, import / export, TTL, streams                |
| <img src="docs/public/icons/services/rds.svg" width="20" height="20" alt="">            | [RDS](https://ngtrthvu3007.github.io/local-console/services/rds)                        | Real PostgreSQL and MySQL databases you can connect to from your machine                             |
| <img src="docs/public/icons/services/docdb.svg" width="20" height="20" alt="">          | [DocumentDB](https://ngtrthvu3007.github.io/local-console/services/docdb)               | Real MongoDB clusters, connection strings, a ready command to open them in Compass or mongosh        |
| <img src="docs/public/icons/services/cloudfront.svg" width="20" height="20" alt="">     | [CloudFront](https://ngtrthvu3007.github.io/local-console/services/cloudfront)          | Distributions in front of S3, served at a local URL, extra origins and behaviors, invalidations      |
| <img src="docs/public/icons/services/sqs.svg" width="20" height="20" alt="">            | [SQS](https://ngtrthvu3007.github.io/local-console/services/sqs)                        | Standard and FIFO queues, peek without consuming, send and poll, dead-letter queues and redrive      |
| <img src="docs/public/icons/services/sns.svg" width="20" height="20" alt="">            | [SNS](https://ngtrthvu3007.github.io/local-console/services/sns)                        | Topics, SQS / Lambda / HTTP subscriptions with filter policies, publish, SMS inbox                   |
| <img src="docs/public/icons/services/kinesis.svg" width="20" height="20" alt="">        | [Kinesis](https://ngtrthvu3007.github.io/local-console/services/kinesis)                | Streams, read records by shard, put test records, Lambda triggers                                    |
| <img src="docs/public/icons/services/eventbridge.svg" width="20" height="20" alt="">    | [EventBridge](https://ngtrthvu3007.github.io/local-console/services/eventbridge)        | Buses, events, rules with a pattern tester, input transformers and dead-letter queues, Scheduler     |
| <img src="docs/public/icons/services/appsync.svg" width="20" height="20" alt="">        | [AppSync](https://ngtrthvu3007.github.io/local-console/services/appsync)                | GraphQL APIs: schema, DynamoDB / Lambda data sources, JS or VTL resolvers, run queries               |
| <img src="docs/public/icons/services/stepfunctions.svg" width="20" height="20" alt="">  | [Step Functions](https://ngtrthvu3007.github.io/local-console/services/stepfunctions)   | State machines, start executions, follow every step, see why a step failed                           |
| <img src="docs/public/icons/services/cloudformation.svg" width="20" height="20" alt=""> | [CloudFormation](https://ngtrthvu3007.github.io/local-console/services/cloudformation)  | Stacks from CDK or SAM: events, resources, outputs, resources Floci stubbed                          |
| <img src="docs/public/icons/services/logs.svg" width="20" height="20" alt="">           | [CloudWatch Logs](https://ngtrthvu3007.github.io/local-console/services/logs)           | Log groups of every service, search with filter patterns, auto refresh, subscription filters         |
| <img src="docs/public/icons/services/elasticache.svg" width="20" height="20" alt="">    | [ElastiCache](https://ngtrthvu3007.github.io/local-console/services/elasticache)        | Valkey / Redis OSS clusters: endpoints, browse and edit keys                                         |
| <img src="docs/public/icons/services/mq.svg" width="20" height="20" alt="">             | [Amazon MQ](https://ngtrthvu3007.github.io/local-console/services/mq)                   | RabbitMQ brokers: queues and exchanges, publish and peek messages                                    |
| <img src="docs/public/icons/services/ses.svg" width="20" height="20" alt="">            | [SES](https://ngtrthvu3007.github.io/local-console/services/ses)                        | Mailbox of every email your app sent, identities, templates, configuration sets                      |
| <img src="docs/public/icons/services/cognito.svg" width="20" height="20" alt="">        | [Cognito](https://ngtrthvu3007.github.io/local-console/services/cognito)                | User pools, users, groups, app clients, test sign-in with decoded tokens, Lambda triggers, hosted UI |
| <img src="docs/public/icons/services/secretsmanager.svg" width="20" height="20" alt=""> | [Secrets Manager](https://ngtrthvu3007.github.io/local-console/services/secretsmanager) | Plaintext or key / value secrets, rotation with a Lambda function                                    |
| <img src="docs/public/icons/services/kms.svg" width="20" height="20" alt="">            | [KMS](https://ngtrthvu3007.github.io/local-console/services/kms)                        | Keys and aliases, try encrypt / decrypt, sign / verify, HMAC                                         |
| <img src="docs/public/icons/services/ssm.svg" width="20" height="20" alt="">            | [SSM Parameter Store](https://ngtrthvu3007.github.io/local-console/services/ssm)        | String, StringList and SecureString parameters, version history                                      |
| <img src="docs/public/icons/services/bedrock.svg" width="20" height="20" alt="">        | [Bedrock](https://ngtrthvu3007.github.io/local-console/guide/ai)                        | `Converse` with stub answers from the optional AI service, no real model yet                         |

Across the console: 🔗 resources link to each other like on AWS · 🔍 search services and resources with `/` · 📌 pin the services you use · ❓ a help panel with common tasks on every service page but the AI pages · 🔌 copy-paste settings and Node.js / Python code to connect your app · 🏗️ see your Terraform / OpenTofu states, unlock a stuck one, and spot resources Terraform manages · 🧹 wipe all data from Console Home · 🌗 light and dark mode.

Full tour: **[Services](https://ngtrthvu3007.github.io/local-console/services/)**.

## Quick start

Requires [Docker](https://docs.docker.com/get-started/get-docker/). Save as `docker-compose.yml`:

```yaml
services:
  floci:
    image: floci/floci:${FLOCI_VERSION:-2.8.0}
    ports: ["127.0.0.1:4566:4566", "127.0.0.1:6379-6399:6379-6399", "127.0.0.1:7001-7099:7001-7099"]
    environment:
      FLOCI_SERVICES_UI_ENABLED: "false"
      FLOCI_STORAGE_MODE: hybrid # keep data across restarts
      FLOCI_HOSTNAME: localhost.floci.io
      FLOCI_TLS_ENABLED: ${FLOCI_TLS_ENABLED:-false}
      FLOCI_SERVICES_EC2_VPC_NETWORKS_ENABLED: "false"
      FLOCI_SERVICES_LAMBDA_DOCKER_FLAGS: ${AI_LAMBDA_DOCKER_FLAGS:-}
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

  ai:
    image: ghcr.io/ngtrthvu3007/local-console-ai:latest
    profiles: [ai]
    ports: ["127.0.0.1:3702:3702"]

volumes:
  floci-data:
```

```bash
docker compose up -d
```

- 🖥️ Console: **<http://localhost:3701>**
- 🔌 Point your app at Floci: `AWS_ENDPOINT_URL=http://localhost:4566` (Console Home shows the full settings)

Calling Amazon Bedrock? The `ai` service is off by default: start it with `docker compose --profile ai up -d`. Its answers are stubs for now. See [AI on your machine](https://ngtrthvu3007.github.io/local-console/guide/ai).

More: [Getting started](https://ngtrthvu3007.github.io/local-console/guide/getting-started) · [Configuration](https://ngtrthvu3007.github.io/local-console/guide/configuration).

### Already running Floci?

Local Console is listed as a [known console](https://github.com/floci-io/floci/blob/main/docs/ui/console-contract.md#known-consoles) in Floci's docs. Set one variable on Floci and open `http://localhost:4566/_floci/ui`:

```yaml
environment:
  FLOCI_SERVICES_UI_IMAGE: ghcr.io/ngtrthvu3007/local-console:latest
```

## MCP server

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

There are tools for every service in the console except Bedrock. The most used ones are on from the start; add `?services=all` to get them all, or `?read_only=true` if your assistant should only look.

Details: **[MCP guide](https://ngtrthvu3007.github.io/local-console/guide/mcp)**.

## For local development only

There's no sign-in, so keep the ports on `127.0.0.1`. The console only answers on `localhost`, and it can only do what Floci does: see [Known limitations](https://ngtrthvu3007.github.io/local-console/guide/limitations).

## Roadmap

Where we're heading, not a promise:

- 🛠️ **Next:** local Bedrock calls answered by a model on your machine, with a small Knowledge Base for RAG.
- 🔬 **Researching:** more Bedrock APIs (streaming, tool use), more ECS options.
- ⏳ **Waiting for emulators:** support for [AWS Emulator](https://docs.aws.amazon.com/emulator/) once it matures, and features that need Floci to emulate more.

Full list and how to suggest ideas: **[ROADMAP.md](ROADMAP.md)**.

## Links

- 📖 [Documentation](https://ngtrthvu3007.github.io/local-console/)
- 🛠️ [Troubleshooting](https://ngtrthvu3007.github.io/local-console/guide/troubleshooting)
- 📣 [Announcements](https://ngtrthvu3007.github.io/local-console/announcements): releases and supported Floci versions
- 🗺️ [Roadmap](ROADMAP.md): where the project is heading, shaped by your feedback
- 🐛 [Issues](https://github.com/ngtrthvu3007/local-console/issues): bug reports and feature requests

## Contributing

Bug reports, ideas, code and translations are all welcome, however small, and the release notes thank everyone who helped. [Open an issue](https://github.com/ngtrthvu3007/local-console/issues/new/choose), or see [CONTRIBUTING.md](CONTRIBUTING.md) for how to run the project and send a PR.

Local Console is built with the help of AI coding assistants, and we review and test every change. [CLAUDE.md](CLAUDE.md) describes the project's direction and conventions, for them and for you.

## License

[MIT](LICENSE) © Local Console contributors

Built with [Floci](https://github.com/floci-io/floci) · [Cloudscape](https://cloudscape.design) · [AWS SDK for JavaScript v3](https://github.com/aws/aws-sdk-js-v3) · [Tabler Icons](https://tabler.io/icons) · [React](https://react.dev)
