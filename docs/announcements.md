---
description: "Project news: releases, notable changes, deprecations and changes to the supported Floci version. Newest first."
---

# Announcements

Project news: releases, notable changes, deprecations and changes to the supported Floci version. Newest first.

<!-- Add new entries below this line, newest first: "## vX.Y.Z — Title", a short paragraph, then bullets. -->

## v1.0.1 — Fixes and security hardening

A patch release with fixes from day-to-day use of 1.0.0, two security hardenings and a smaller image. Nothing to change in your setup.

- **Security:** other websites can't embed the console in a frame, and requests whose `Origin` isn't the console are rejected, also in browsers that don't send `Sec-Fetch-Site`.
- **Fix:** search finds services by what they do (`queue`, `redis`, `bucket`), not only by name.
- **Fix:** a list that failed while Floci was going down loads again by itself once Floci answers.
- **Fix:** the region in the top bar opens a menu that says it comes from `AWS_REGION` and links to how to change it.
- **Fix:** Lambda › Triggers lists API Gateway permissions without a source ARN (quick-create, SAM, Terraform) as "Any API".
- **Fix:** `docker compose stop` stops the console at once instead of after 10 seconds.
- **Usability:** browser tabs are titled after the page, the sidebar closes on narrow windows (side by side with an editor), log timestamps show their time zone, and there is a "Skip to main content" link.
- **Image:** about half the size of 1.0.0, with up-to-date Alpine packages and no npm inside (the console never runs it).
- **Supported Floci version:** 2.4.0.

## Listed as a known Floci console

Local Console is now listed in the [known consoles](https://github.com/floci-io/floci/blob/main/docs/ui/console-contract.md#known-consoles) table of Floci's own docs. If you already run Floci, setting `FLOCI_SERVICES_UI_IMAGE: ghcr.io/ngtrthvu3007/local-console:latest` is all it takes. See [Run as Floci's web console](./guide/getting-started#run-as-floci-s-web-console).

## v1.0.0 — First public release

Local Console is now available as a Docker image: a web UI in the style of the AWS Console, plus an MCP server, for the [Floci](https://github.com/floci-io/floci) local AWS emulator.

- **Image:** `ghcr.io/ngtrthvu3007/local-console`, for `linux/amd64` and `linux/arm64`. See [Getting started](./guide/getting-started).
- **Supported Floci version:** 2.4.0.
- **24 services:** compute (Lambda, EC2, ECS), storage and databases (S3, DynamoDB, RDS, DocumentDB, ElastiCache), networking (CloudFront, API Gateway), messaging and integration (SQS, SNS, Kinesis, EventBridge, AppSync, Step Functions, Amazon MQ, SES), security (Cognito, Secrets Manager, KMS) and management (CloudFormation, CloudWatch Logs, SSM Parameter Store). See [Services](./services/).
- **MCP server** at `/mcp` with tools for Floci status, SQS and SES, plus a read-only mode. See [MCP server](./guide/mcp).
- **Runs as Floci's web console:** the image follows the [Floci console contract](https://github.com/floci-io/floci/blob/main/docs/ui/console-contract.md), so setting `FLOCI_SERVICES_UI_IMAGE` on Floci is the only step. See [Run as Floci's web console](./guide/getting-started#run-as-floci-s-web-console).
