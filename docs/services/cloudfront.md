---
title: "Amazon CloudFront"
description: "Local Amazon CloudFront console for Floci. Put a distribution in front of an S3 bucket or your local API and open it at a local URL. Handy to test a static site, a single-page app or path-based routing before you deploy."
---

# ![](/icons/services/cloudfront.svg) Amazon CloudFront

Put a distribution in front of an S3 bucket or your local API and open it at a local URL. Handy to test a static site, a single-page app or path-based routing before you deploy.

![Behaviors of a CloudFront distribution](/images/cloudfront.png)

## Features

### Distributions

- List distributions with status, description, local URL, origins and last modified date; find by ID, description or origin.
- **Create distribution** for a bucket: default root object, **Single-page app** (serves the root object with 200 for 403 and 404), description.
- **Enable**, **Disable** and **Delete** (only disabled distributions can be deleted).
- **Stack: X** link to CloudFormation when the distribution was created by a stack.

### General

- Details: distribution ID, ARN, AWS domain name, last modified.
- **Connect** card: the local URL with **Open**, plus Node.js and Python samples that create an invalidation (the last step of a deploy script).
- **Edit** settings: description, default root object, single-page app.
- Error pages table: HTTP error code, response page path, response code.

### Origins

- List origins with type, bucket or address, and origin path; buckets link to S3.
- **Create origin**, **Edit**, **Delete**: S3 bucket in Floci or custom origin (domain, protocol, port), optional origin path.
- An origin still used by a behavior can't be deleted.

### Behaviors

- List behaviors in precedence order with path pattern, origin and cache, origin request and response headers policies.
- **Create behavior** (path pattern, origin), **Edit**, **Delete**, **Move up** / **Move down**; the default behavior stays last.

### Invalidations

- **Create invalidation** with one path per line.
- List invalidations with status and creation time.

## Typical workflow

1. Upload your built site to a bucket in S3.
2. On **Distributions**, choose **Create distribution**, pick the bucket, and turn on **Single-page app** if your app uses client-side routes.
3. Open the **Local URL** from the list or the **General** tab to see your site.
4. To route `/api/*` to your app, add a custom origin on the **Origins** tab, then add a behavior for `/api/*` on the **Behaviors** tab. A new behavior to a custom origin uses the managed **CachingDisabled** cache policy and **AllViewerExceptHostHeader** origin request policy, so your app gets every query string, cookie and header except `Host`; a behavior to a bucket uses **CachingOptimized**. Editing a behavior keeps its policies.

## Works with

- [Amazon S3](./s3.md): buckets are origins; a bucket's Properties tab lists the distributions serving it, with **Create distribution**.
- [AWS CloudFormation](./cloudformation.md): distributions created by a stack link to it.

## MCP tools

<!--@include: ../guide/mcp.md#cloudfront-->

Not on by default: add `cloudfront` to `services`, or use `services=all`. See the [MCP guide](../guide/mcp.md).

## Limitations

- Floci serves distributions for real but never caches anything. Invalidations complete at once, and cache policies only choose the headers, cookies and query strings sent to a custom origin. Floci also reports every distribution as deployed, so the list only shows Enabled / Disabled.
- Floci doesn't run CloudFront Functions or Lambda@Edge attached to behaviors.
- Floci returns only the `*.cloudfront.net` domain. Use the local URL (`http://<distribution-id>.cloudfront.localhost.floci.io:4566/`, on Floci's port) instead. It needs public DNS, so it doesn't work offline, and containers in the compose can't reach it (the name points at `127.0.0.1`).
- A custom origin on your machine (`host.docker.internal`) answers 502 until you start Floci with `FLOCI_SERVICES_CLOUDFRONT_ALLOWED_PRIVATE_ORIGIN_HOSTS=host.docker.internal` ([Configuration](../guide/configuration.md#cloudfront-origins-on-your-machine)).
- An S3 website endpoint used as a custom origin is fetched from real AWS. For buckets in Floci, choose **S3 bucket** instead.
- Floci accepts settings AWS rejects (duplicate origin IDs or path patterns, behaviors pointing at a missing origin). The console blocks them for you.
