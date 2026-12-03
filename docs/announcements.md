---
description: "Project news: releases, notable changes, deprecations and changes to the supported Floci version. Newest first."
---

# Announcements

Project news: releases, notable changes, deprecations and changes to the supported Floci version. Newest first.

<!-- Add new entries below this line, newest first: "## vX.Y.Z — Title", a short paragraph, then bullets. -->

## Listed as a known Floci console

Local Console is now listed in the [known consoles](https://github.com/floci-io/floci/blob/main/docs/ui/console-contract.md#known-consoles) table of Floci's own docs. If you already run Floci, setting `FLOCI_SERVICES_UI_IMAGE: ghcr.io/ngtrthvu3007/local-console:latest` is all it takes. See [Run as Floci's web console](./guide/getting-started#run-as-floci-s-web-console).

## v1.0.0 — First public release

Local Console is now available as a Docker image: a web UI in the style of the AWS Console, plus an MCP server, for the [Floci](https://github.com/floci-io/floci) local AWS emulator.

- **Image:** `ghcr.io/ngtrthvu3007/local-console`, for `linux/amd64` and `linux/arm64`. See [Getting started](./guide/getting-started).
- **Supported Floci version:** 2.4.0.
- **24 services:** compute (Lambda, EC2, ECS), storage and databases (S3, DynamoDB, RDS, DocumentDB, ElastiCache), networking (CloudFront, API Gateway), messaging and integration (SQS, SNS, Kinesis, EventBridge, AppSync, Step Functions, Amazon MQ, SES), security (Cognito, Secrets Manager, KMS) and management (CloudFormation, CloudWatch Logs, SSM Parameter Store). See [Services](./services/).
- **MCP server** at `/mcp` with tools for Floci status, SQS and SES, plus a read-only mode. See [MCP server](./guide/mcp).
- **Runs as Floci's web console:** the image follows the [Floci console contract](https://github.com/floci-io/floci/blob/main/docs/ui/console-contract.md), so setting `FLOCI_SERVICES_UI_IMAGE` on Floci is the only step. See [Run as Floci's web console](./guide/getting-started#run-as-floci-s-web-console).
