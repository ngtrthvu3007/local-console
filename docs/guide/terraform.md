---
description: "Run Terraform or OpenTofu against Floci. Point AWS_ENDPOINT_URL at it, keep the state in an S3 bucket with use_lockfile, see it on the Terraform page, and force unlock a stuck lock."
---

# Terraform & OpenTofu

Terraform and OpenTofu reach Floci the same way your app does, through `AWS_ENDPOINT_URL`. Everything they create shows up in the console, so you can check the result right after `apply`.

::: tip
Console Home has a **Terraform / OpenTofu** tab in **Connect your app**, filled in with the region you are viewing.
:::

## Provider

```hcl
provider "aws" {
  region            = "ap-southeast-1"
  s3_use_path_style = true
}
```

```bash
AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test \
AWS_ENDPOINT_URL=http://localhost:4566 terraform apply
```

- **No `endpoints` block.** The AWS provider and the S3 backend both read `AWS_ENDPOINT_URL`, so you don't list an endpoint for each service.
- **Path-style S3.** `s3_use_path_style` and the backend's `use_path_style` send bucket names in the path, like the `forcePathStyle` setting of other S3 clients.
- **Credentials are needed.** Floci takes the `test` keys, but the provider refuses to start without any.
- **Region:** use the same region as the console, otherwise you won't see the resources in its lists.
- **OpenTofu** reads the same settings: run `tofu` instead of `terraform`.

## Keep the state in S3

Create a bucket for the state on the [S3](../services/s3.md) page, then add a backend:

```hcl
terraform {
  backend "s3" {
    bucket         = "terraform-state"
    key            = "app/terraform.tfstate"
    region         = "ap-southeast-1"
    use_lockfile   = true
    use_path_style = true
  }
}
```

Run `terraform init` with the same variables as `apply`. While a plan or apply runs, the lock lives as an object next to the state (`app/terraform.tfstate.tflock`), and it's removed when the run ends.

## See states in the console

The **Terraform** page lists every state in your S3 buckets with its workspace, last modified time and lock. Open one to see its resources, data sources and output names. Output values and attributes other than `id` and `region` are never shown.

![Resources and outputs of a Terraform state](/images/terraform.png)

- **S3 backend only.** States kept elsewhere (local file, remote service) don't appear.
- **The key must end with `.tfstate`.** Other keys are ignored.
- **A resource in another region** links to its page and switches the console to that region first.
- **Managed by Terraform.** A resource page shows the state and address that manage the resource, so you know the next apply overwrites changes made in the console. It works with up to 20 states: with more, no label shows. Encrypted states are skipped.
- **Force unlock** is on a locked state's page. It shows the lock ID, who holds it and for which operation, and deletes the lock only if the ID still matches. A lock younger than 15 minutes carries a stronger warning, since an apply may still be running.
- **DynamoDB table locks** are not shown.

## SQS queues take about 25 seconds

Each `aws_sqs_queue` takes about 25 seconds to create on Floci (checked on 2.6.0 and 2.7.0). Floci creates the queue right away, but the AWS provider waits before it reads the queue back. Nothing is stuck, so let it finish.

## Clear a stuck lock

A run that is killed (closed terminal, stopped container) leaves its lock behind, and the next run stops with:

```text
Error: Error acquiring the state lock

Error message: operation error S3: PutObject, https response error
StatusCode: 412, ... api error PreconditionFailed: At least
one of the pre-conditions you specified did not hold
```

Open the state on the **Terraform** page, choose **Force unlock**, and run again. Before you unlock, make sure no other run is in progress: the lock is what stops two runs from writing the state at once.

With an assistant connected to the [MCP server](./mcp.md), ask why the state is locked: it reads who holds the lock, for which operation and since when. After you agree, it calls `terraform_force_unlock` with the lock ID, which removes the lock only if it hasn't changed since it was read.

A killed run can also leave resources in Floci that are not in the state yet, and the next apply fails with errors such as `BucketAlreadyOwnedByYou`. Delete them on their service page before running again, or bring them into the state with `terraform import`.

## Creating a bucket fails with `no such host`

Creating an `aws_s3_bucket` also reads its tags through S3 Control at `<account>.<host>:4566`, for example `000000000000.localhost:4566`. Path-style settings don't cover this call. If the name doesn't resolve, as on some Linux setups or with `http://floci:4566` inside Compose, apply stops with:

```text
Error: listing tags for S3 (Simple Storage) Bucket (...): operation error S3 Control:
ListTagsForResource, ... dial tcp: lookup 000000000000.localhost ...: no such host
```

On your machine, the fix is to use `AWS_ENDPOINT_URL=http://localhost.floci.io:4566` instead, since every `*.localhost.floci.io` name resolves to `127.0.0.1` through public DNS.

## MCP tools

| Tool                     | What it does                                                                                                           |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `terraform_read_state`   | List the states in every bucket with their locks, get one with its lock ID, outputs and counts, or list its resources. |
| `terraform_force_unlock` | Remove the lock of a state, only when the lock ID still matches.                                                       |

See the [MCP guide](./mcp.md) to connect your assistant. Output values and attributes other than `id` and `region` are never returned.
