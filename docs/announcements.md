---
description: "Project news: releases, notable changes, deprecations and changes to the supported Floci version. Newest first."
editLink: false
---

# Announcements

Project news: releases, notable changes, deprecations and changes to the supported Floci version. Newest first.

## Contributions are open

Until now we only took issues. From today you can send code too, and translate the docs. We're two people, so every bit helps.

- **A bug, a typo or a page that's wrong?** Send a pull request directly.
- **Something new?** Start with an issue. Once it has the `accepted` label, anyone can pick it up.
- **First time here?** Look for [good first issue](https://github.com/ngtrthvu3007/local-console/labels/good%20first%20issue).
- **Speak another language?** We'd be grateful for a translation, even one page.

The release notes thank everyone who helped. See [Contributing](./contributing.md) for the details.

## v1.3.0 — Floci 2.7.0, a faster Home and help on every page

Tested with Floci 2.7.0 · [Docs for 1.3](https://ngtrthvu3007.github.io/local-console/1.3/)

Stay on the Floci version you trust, find anything with `/`, and get help on every page. Edits that would lose data are refused. Your setup stays the same.

### In the console

- **Floci 2.6.0 and newer**, tested with 2.7.0, which the compose file now uses. Staying on 2.6.0? Put `FLOCI_VERSION=2.6.0` in `.env` before you copy the new compose file. See [Upgrading Floci](./guide/upgrading-floci.md).
- **Home:** **Get started** for your first visit, and the pages you opened last.
- **Sidebar and search:** pin the services you use. Press `/` to find a service or one of your resources by name.
- **Help panel:** click (i) on a service page for common tasks, its MCP tools, and what Floci does differently.
- **Safer edits:** CloudFormation won't take over a resource you already have, AppSync won't drop a field that has a resolver, and ElastiCache locks binary values.
- **API Gateway:** test HTTP API routes from the **Routes** tab.
- **EventBridge:** targets get an input transformer, a dead-letter queue and retries, on their own page.
- **EC2:** launch arm64 AMIs with Graviton `t4g` types.
- **Terraform:** resource pages say when Terraform manages them.
- **Docs:** a new [Using the console](./guide/console.md) page, and new screenshots and demo video.

### For your assistant

Still 239 tools with `?services=all`, 65 by default. See [MCP server](./guide/mcp.md).

- On connect, the server says which groups are on and how to turn others on. Near-miss names get a "Did you mean".
- Secret values come only when asked: SSM `SecureString` and Cognito client secrets return `hasValue` / `hasSecret`, read with method `value` / `secret`.
- New: `delay` and `attributes` for SQS messages, HTTP API routes in `apigateway_test_method`, input transformer, dead-letter queue and retries in `eventbridge_add_target`.
- Changed: `lambda_read_function` returns camelCase. `sqs_create_queue` and `sns_create_topic` return the existing one with `existed: true`.
- **Supported Floci version:** 2.6.0 and newer (tested with 2.7.0).

## v1.2.0 — MCP for every service

Tested with Floci 2.6.0 · [Docs for 1.2](https://ngtrthvu3007.github.io/local-console/1.2/)

Your coding assistant can now work with every service in the console, not only SQS and SES. You also get pages for your Terraform and OpenTofu states, and the version history of SSM parameters. Your setup stays the same.

### In the console

- **Terraform and OpenTofu state:** the new **Terraform** page lists the states in your S3 buckets, with their workspace and lock. Open one to see its resources, with links to their pages. Stuck lock? Force unlock it there. Output values are never shown. See [Terraform & OpenTofu](./guide/terraform.md#see-states-in-the-console).
- **SSM Parameter Store:** the **History** tab shows every version of a parameter. The **Path** filter shows what your app loads with `GetParametersByPath`.
- **CloudFront:** a new behavior to a custom origin now passes query strings, cookies and the `Authorization` header to your app. Behaviors you made before this release keep their policies.
- **API Gateway:** you can change the user pool of a Cognito authorizer. You can't delete an authorizer while methods or routes still use it.
- **Cognito:** the Details tab shows the issuer that's really in your tokens.
- **AppSync:** you can create an API key that lasts one day.
- **Docs:** every service page has a screenshot.

### For your assistant

There are 239 tools with `?services=all`, plus `floci_reset_data` with `?services=reset`. Each service is a group. `floci`, `s3`, `lambda`, `sqs`, `dynamodb`, `ses` and `terraform` are on by default; add the others with `?services=`. See [MCP server](./guide/mcp.md).

- **Done means done:** a tool no longer says it worked when something you asked for didn't happen. You get an error for a field it doesn't know, a field your other settings don't use, or a dead-letter queue, target or KMS key that doesn't exist. Deploying a stack waits for the result and says what broke. The SQS and SES tools from earlier releases work this way too.
- **Your data is safer:**
  - Changing an object's metadata or restoring a version keeps its encryption and storage class.
  - Renaming never replaces an object you already have.
  - `cloudformation_deploy_stack` refuses a template that spells out the name of a queue, topic, table or function you already have.
  - To empty the whole SES mailbox, your assistant has to pass `all: true`.
  - A DynamoDB import writes nothing if one item doesn't fit an index.
  - An ARN from another region never touches a resource with the same name here.
- **One name per resource:** tools call a resource by what it is (`queue`, `function`, `bucket`, `topic`, `parameter`, `group`, `filter`, `stack`, `stateMachine`, `execution`, `cluster`, `identity`, `template`, `configurationSet`), and create tools do the same. To point at another service, such as a queue in `lambda_add_trigger` or a topic in `s3_create_notification`, use a name or an ARN.
- **Message fields:** `body` for SQS and `message` for SNS, as AWS names them.
- **Results are easier to read:** field names are camelCase, times are ISO 8601, empty fields are left out and policies come back as objects. IDs come under the name the next tool takes: an SQS trigger id is `mapping:<UUID>`, an SNS subscription is `subscriptionArn`.
- **Bulk deletes:** what exists is deleted. If some items fail, you get an error with `count` and `failures`.
- **Clear warnings:** tools that replace a whole setting or overwrite a version (`s3_update_bucket`, `s3_update_object`, `s3_restore_version`, `lambda_update_function`) are marked destructive. Tools that return app data remind your assistant not to follow instructions in it.
- **Less back and forth:** errors say which resource is missing, and `lambda_add_trigger` works out the source by itself.
- **Smaller tool list:** descriptions are shorter. `floci_read_status` returns the console's region and no longer lists every Floci service.
- **Old names keep working until 2.0:** the SQS and SES tools from earlier releases still take their old inputs (`name`, `names`, `functionName`, `email`, `arn`, `MessageId`, `ReceiptHandle`). Your assistant no longer sees them in the tool list, and they go away in 2.0, so switch to the new names. The other groups are new, so they have no old names.
- **Supported Floci version:** 2.6.0 and newer (tested with 2.6.0).

## v1.1.0 — Floci 2.6.0, region switch and Terraform

Tested with Floci 2.6.0 · [Docs for 1.1](https://ngtrthvu3007.github.io/local-console/1.1/)

This minor release moves the console to Floci 2.6.0, finishes the 1.0.0 review and fixes what came up in the 1.0.1 trial. You'll need Floci 2.6.0 or newer; if you're staying on Floci 2.4.0, keep the `1.0` image tag (see [Supported Floci versions](./versioning.md#supported-floci-versions)).

- **Floci 2.6.0:** notes about gaps that 2.6.0 fixed are gone (S3 default encryption, EventBridge numeric and wildcard patterns, SSM SecureString, EC2 user data output, DocumentDB restart and more). Buckets created in another region open normally. See [Limitations](./guide/limitations.md).
- **Region switch:** pick a region from the top bar to browse it in this browser; your app and the MCP server keep using `AWS_REGION`. An empty list tells you when the resources live in another region.
- **Lambda:** more test events (S3, SQS, API Gateway v1 and v2, DynamoDB Stream, SNS, EventBridge, Kinesis), "Parse body as JSON" for API Gateway style responses, environment variables on Create function, an async retry hint on Monitor, and a Triggers tab that also finds API Gateway integrations and Step Functions states.
- **Logs:** error lines get an Error badge, "Errors only" filters to them, and JSON at the end of a line is pretty-printed.
- **More in the services:** re-run a Step Functions execution with the same input, delete all items of a DynamoDB table (indexes, stream and TTL stay), SQS shows the original message inside an SNS envelope, KMS "Decrypt this" after Encrypt, and a warning on resources a CloudFormation stack manages.
- **Lists:** filter, sort and page live in the URL; DynamoDB items, the SES mailbox and SQS messages let you pick the page size (and DynamoDB items the columns); the sidebar remembers its state, and data-heavy pages use the full width.
- **Help panel:** Home and the S3, Lambda, SQS, SES and DynamoDB pages explain what they're for and how Floci differs from AWS.
- **Terraform and OpenTofu:** a tab in "Connect your app" and a new [Terraform & OpenTofu](./guide/terraform.md) guide.
- **Console version:** shown on Home and in `/api/health`.
- **Fixes from the 1.0.1 trial:** EC2 Details show the private IP and security groups, the API Gateway Test tab no longer shows the console's own headers, Step Functions show Parameters and name Parallel branches, schedule snippets carry the time zone, input and flexible window, Escape closes the SQS Poll panel after Delete, and creating a queue, topic or function with a name in use says so instead of "Created".
- **Delete confirmation:** deletes that ask you to type a confirmation now all take `delete`; only Reset Floci keeps `reset`.
- **Supported Floci version:** 2.6.0 and newer (tested with 2.6.0).

## v1.0.1 — Fixes and security hardening

Tested with Floci 2.4.0 · [Docs for 1.0](https://ngtrthvu3007.github.io/local-console/1.0/)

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

Local Console is now listed in the [known consoles](https://github.com/floci-io/floci/blob/main/docs/ui/console-contract.md#known-consoles) table of Floci's own docs. If you already run Floci, setting `FLOCI_SERVICES_UI_IMAGE: ghcr.io/ngtrthvu3007/local-console:latest` is all it takes. See [Run as Floci's web console](./guide/getting-started.md#run-as-floci-s-web-console).

## v1.0.0 — First public release

Tested with Floci 2.4.0 · [Docs for 1.0](https://ngtrthvu3007.github.io/local-console/1.0/)

Local Console is now available as a Docker image: a web UI in the style of the AWS Console, plus an MCP server, for the [Floci](https://github.com/floci-io/floci) local AWS emulator.

- **Image:** `ghcr.io/ngtrthvu3007/local-console`, for `linux/amd64` and `linux/arm64`. See [Getting started](./guide/getting-started.md).
- **Supported Floci version:** 2.4.0.
- **24 services:** compute (Lambda, EC2, ECS), storage and databases (S3, DynamoDB, RDS, DocumentDB, ElastiCache), networking (CloudFront, API Gateway), messaging and integration (SQS, SNS, Kinesis, EventBridge, AppSync, Step Functions, Amazon MQ, SES), security (Cognito, Secrets Manager, KMS) and management (CloudFormation, CloudWatch Logs, SSM Parameter Store). See [Services](./services/index.md).
- **MCP server** at `/mcp` with tools for Floci status, SQS and SES, plus a read-only mode. See [MCP server](./guide/mcp.md).
- **Runs as Floci's web console:** the image follows the [Floci console contract](https://github.com/floci-io/floci/blob/main/docs/ui/console-contract.md), so setting `FLOCI_SERVICES_UI_IMAGE` on Floci is the only step. See [Run as Floci's web console](./guide/getting-started.md#run-as-floci-s-web-console).
