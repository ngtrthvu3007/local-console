---
description: "Project news: releases, notable changes, deprecations and changes to the supported Floci version. Newest first."
---

# Announcements

Project news: releases, notable changes, deprecations and changes to the supported Floci version. Newest first.

## v1.2.0 — MCP for every service

Your coding assistant can now work with every service in the console, not only SQS and SES. This minor release also adds Terraform and OpenTofu state pages and the version history of SSM parameters. You don't need to change your setup.

### In the console

- **Terraform and OpenTofu state:** a new **Terraform** page lists the states in your S3 buckets with their workspace and lock. Open one to see its resources with links to their pages, and force unlock a stuck lock. Output values are never shown. See [Terraform & OpenTofu](./guide/terraform#see-states-in-the-console).
- **SSM Parameter Store:** a **History** tab with every version of a parameter, and a **Path** filter that shows what your app loads with `GetParametersByPath`.
- **CloudFront:** a new behavior to a custom origin now passes query strings, cookies and the `Authorization` header to your app. Behaviors made before this release keep their policies.
- **API Gateway:** you can change the user pool of a Cognito authorizer, and an authorizer that methods or routes still use can't be deleted.
- **Cognito:** the Details tab shows the issuer that is really in the tokens.
- **AppSync:** creating an API key that lasts one day works.
- **Docs:** a screenshot on every service page.

### For your assistant

Every service has its own group of tools, 240 in all. The groups `floci`, `s3`, `lambda`, `sqs`, `dynamodb`, `ses` and `terraform` are on by default; add the others with `?services=`. See [MCP server](./guide/mcp).

- **One name per resource:** tools take the resource by its noun (`queue`, `function`, `bucket`, `topic`, `parameter`, `group`, `filter`, `stack`, `stateMachine`, `execution`, `cluster`, `identity`, `template`, `configurationSet`), and create tools use the same field. References to another service (for example a queue in `lambda_add_trigger` or a topic in `s3_create_notification`) take a name or an ARN.
- **Message fields:** `body` for SQS and `message` for SNS, as AWS names them.
- **Results:** camelCase fields, ISO 8601 times, empty fields left out, policies returned as objects, and IDs under the name the next tool takes (an SQS trigger id is `mapping:<UUID>`, an SNS subscription is `subscriptionArn`).
- **Bulk deletes:** when some items fail, the answer is an error with `count` and `failures`.
- **Safer defaults:** tools that replace a whole setting or overwrite a version (`s3_update_bucket`, `s3_update_object`, `s3_restore_version`, `lambda_update_function`) are marked destructive, and tools that return app data carry the reminder not to follow instructions in it.
- **Done means done:** a tool no longer reports success when something you asked for didn't happen. A field it doesn't know, a field the other settings don't use, or a dead-letter queue, target or KMS key that doesn't exist is an error, and a stack deployment waits for the result and says what broke. This includes the SQS and SES tools from earlier releases.
- **Your data is safer:** changing an object's metadata or restoring a version keeps its encryption and storage class, renaming never replaces an existing object, `cloudformation_deploy_stack` refuses a template that names a queue, topic, table or function you already have, emptying the SES mailbox takes an explicit `all: true`, an import into DynamoDB writes nothing if one item doesn't fit an index, and an ARN from another region never reaches a resource with the same name here.
- **Less back and forth:** deleting a list removes what exists and names the rest, errors say which resource is missing, and `lambda_add_trigger` works out the source by itself.
- **Smaller tool list:** shorter descriptions, and `floci_read_status` returns the console's region and no longer lists every Floci service.
- **Old names keep working until 2.0:** the SQS and SES tools shipped in earlier releases still accept their old inputs (`name`, `names`, `functionName`, `email`, `arn`, `MessageId`, `ReceiptHandle`). They are no longer advertised and are removed in 2.0, so switch to the new names. The other MCP groups are new in this release and have no old names.
- **Supported Floci version:** 2.6.0 and newer (tested with 2.6.0).

## v1.1.0 — Floci 2.6.0, region switch and Terraform

This minor release moves the console to Floci 2.6.0, finishes the 1.0.0 review and fixes what came up in the 1.0.1 trial. You'll need Floci 2.6.0 or newer; if you're staying on Floci 2.4.0, keep the `1.0` image tag (see [Supported Floci versions](./versioning#supported-floci-versions)).

- **Floci 2.6.0:** notes about gaps that 2.6.0 fixed are gone (S3 default encryption, EventBridge numeric and wildcard patterns, SSM SecureString, EC2 user data output, DocumentDB restart and more). Buckets created in another region open normally. See [Limitations](./guide/limitations).
- **Region switch:** pick a region from the top bar to browse it in this browser; your app and the MCP server keep using `AWS_REGION`. An empty list tells you when the resources live in another region.
- **Lambda:** more test events (S3, SQS, API Gateway v1 and v2, DynamoDB Stream, SNS, EventBridge, Kinesis), "Parse body as JSON" for API Gateway style responses, environment variables on Create function, an async retry hint on Monitor, and a Triggers tab that also finds API Gateway integrations and Step Functions states.
- **Logs:** error lines get an Error badge, "Errors only" filters to them, and JSON at the end of a line is pretty-printed.
- **More in the services:** re-run a Step Functions execution with the same input, delete all items of a DynamoDB table (indexes, stream and TTL stay), SQS shows the original message inside an SNS envelope, KMS "Decrypt this" after Encrypt, and a warning on resources a CloudFormation stack manages.
- **Lists:** filter, sort and page live in the URL; DynamoDB items, the SES mailbox and SQS messages let you pick the page size (and DynamoDB items the columns); the sidebar remembers its state, and data-heavy pages use the full width.
- **Help panel:** Home and the S3, Lambda, SQS, SES and DynamoDB pages explain what they're for and how Floci differs from AWS.
- **Terraform and OpenTofu:** a tab in "Connect your app" and a new [Terraform & OpenTofu](./guide/terraform) guide.
- **Console version:** shown on Home and in `/api/health`.
- **Fixes from the 1.0.1 trial:** EC2 Details show the private IP and security groups, the API Gateway Test tab no longer shows the console's own headers, Step Functions show Parameters and name Parallel branches, schedule snippets carry the time zone, input and flexible window, Escape closes the SQS Poll panel after Delete, and creating a queue, topic or function with a name in use says so instead of "Created".
- **Delete confirmation:** deletes that ask you to type a confirmation now all take `delete`; only Reset Floci keeps `reset`.
- **Supported Floci version:** 2.6.0 and newer (tested with 2.6.0).

## v1.0.1 — Fixes and security hardening

A patch release with fixes from day-to-day use of 1.0.0, two security hardenings and a smaller image. Nothing to change in your setup: pull the new image and you're done.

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
