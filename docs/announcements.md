---
description: "Project news: releases, notable changes, deprecations and changes to the supported Floci version. Newest first."
---

# Announcements

Project news: releases, notable changes, deprecations and changes to the supported Floci version. Newest first.

<!-- Add new entries below this line, newest first: "## vX.Y.Z — Title", a short paragraph, then bullets. -->

## v1.0.1 — Run as Floci's web console

Local Console can now replace Floci's built-in UI: set `FLOCI_SERVICES_UI_IMAGE` on Floci and open `/_floci/ui`.

- **Floci console contract:** the image declares the [Floci console contract](https://github.com/floci-io/floci/blob/main/docs/ui/console-contract.md) labels, so the image name is the only setting. See [Run as Floci's web console](./guide/getting-started#run-as-floci-s-web-console).
- **Fix:** AppSync queries with AWS IAM authorization failed with a signature error when the console reached Floci through an address other than the one in the API's GraphQL URL.
- **Docs:** the site and README now have the Local Console logo.
- **Supported Floci version:** 2.4.0.

## v1.0.0 — First public release

Local Console is now available as a Docker image: a web UI in the style of the AWS Console, plus an MCP server, for the [Floci](https://github.com/floci-io/floci) local AWS emulator.

- **Image:** `ghcr.io/ngtrthvu3007/local-console`, for `linux/amd64` and `linux/arm64`. See [Getting started](./guide/getting-started).
- **Supported Floci version:** 2.4.0.
- **24 services:** compute (Lambda, EC2, ECS), storage and databases (S3, DynamoDB, RDS, DocumentDB, ElastiCache), networking (CloudFront, API Gateway), messaging and integration (SQS, SNS, Kinesis, EventBridge, AppSync, Step Functions, Amazon MQ, SES), security (Cognito, Secrets Manager, KMS) and management (CloudFormation, CloudWatch Logs, SSM Parameter Store). See [Services](./services/).
- **MCP server** at `/mcp` with tools for Floci status, SQS and SES, plus a read-only mode. See [MCP server](./guide/mcp).
